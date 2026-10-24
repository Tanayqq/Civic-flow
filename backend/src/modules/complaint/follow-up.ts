import {caseSupport,followUpText} from './case-guidance';
import {reviewToday} from '../../scripts/validate-seed-data';
import crypto from 'crypto';
import {isDeepStrictEqual} from 'util';
import {z} from 'zod';
import {Response,NextFunction} from 'express';
import {AuthenticatedRequest} from '../../middleware/auth.middleware';
import {prisma} from '../../infrastructure/db';
import {finalizedEvidence} from './assisted-handoff';
export const followUpSchema=z.object({outcome:z.enum(['FIXED','PARTLY_FIXED','STILL_THERE','NOT_OURS','CHECKED','CLOSED','FOLLOW_UP_SENT']),notes:z.string().trim().max(2000).default(''),evidenceId:z.string().min(1).max(200).optional(),reminderOptIn:z.boolean(),office:z.string().trim().min(1).max(160).optional(),replyDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v<=reviewToday()).optional()}).strict().refine(v=>v.outcome!=='NOT_OURS'||Boolean(v.office&&v.replyDate&&v.notes),'Record the office, reply date and reply text');
export async function saveFollowUp(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
 const input=followUpSchema.parse(req.body),key=z.string().min(1).max(200).parse(req.get('Idempotency-Key'));
 const complaint=await prisma.complaint.findFirst({where:{id:req.params.id,user_id:req.user!.userId},include:{status_history:true}});
 if(!complaint)return res.status(404).json({success:false,error:{code:'NOT_FOUND'}});
 if(!['FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED'].includes(complaint.status)&&!complaint.status_history.some(h=>h.status==='FILED_BY_CITIZEN'))return res.status(409).json({success:false,error:{code:'NOT_FILED_BY_CITIZEN'}});
 const id=crypto.createHash('sha256').update(JSON.stringify([req.user!.userId,complaint.id,'citizen_follow_up',key])).digest('hex');
 const old=await prisma.auditLog.findUnique({where:{id}});
 if(old){if(!isDeepStrictEqual(old.metadata,input))return res.status(409).json({success:false,error:{code:'IDEMPOTENCY_CONFLICT'}});return res.json({success:true,data:{followUp:old,idempotent_replay:true}});}
 if(input.outcome==='CLOSED'){const events=await prisma.auditLog.findMany({where:{entity:'complaint',entity_id:complaint.id,user_id:req.user!.userId,action:'citizen_follow_up'},orderBy:[{created_at:'desc'},{id:'desc'}]});const latest=events.find(e=>(e.metadata as any)?.outcome!=='FOLLOW_UP_SENT');if((latest?.metadata as any)?.outcome!=='FIXED')return res.status(409).json({success:false,error:{code:'FIX_NOT_RECORDED'}});}
 if(input.evidenceId){const photo=await prisma.evidence.findFirst({where:{id:input.evidenceId,complaint_id:complaint.id}});if(!photo||!(await finalizedEvidence([photo])))return res.status(409).json({success:false,error:{code:'PHOTO_NOT_FINALIZED'}});}
 const followUp=await prisma.$transaction(async tx=>{
  const result=await tx.auditLog.create({data:{id,user_id:req.user!.userId,entity:'complaint',entity_id:complaint.id,action:'citizen_follow_up',metadata:input}});
  await tx.complaint.update({where:{id:complaint.id},data:{followup_reminder_opt_in:input.reminderOptIn,followup_due_at:input.reminderOptIn&&!['FIXED','CLOSED'].includes(input.outcome)?new Date(Date.now()+7*86400000):null}});
  return result;
 });return res.status(201).json({success:true,data:{followUp}});
}catch(e:any){if(e?.code==='P2002'){const id=crypto.createHash('sha256').update(JSON.stringify([req.user!.userId,req.params.id,'citizen_follow_up',req.get('Idempotency-Key')])).digest('hex');const old=await prisma.auditLog.findUnique({where:{id}});if(old&&isDeepStrictEqual(old.metadata,followUpSchema.parse(req.body)))return res.json({success:true,data:{followUp:old,idempotent_replay:true}});return res.status(409).json({success:false,error:{code:'IDEMPOTENCY_CONFLICT'}});}return next(e);}}

export async function getFollowUpPack(req:AuthenticatedRequest,res:Response,next:NextFunction){try{const lang=z.enum(['en','kn']).default('en').parse(req.query.lang),includeSupport=z.enum(['true','false']).default('false').parse(req.query.includeSupport)==='true';const c=await prisma.complaint.findFirst({where:{id:req.params.id,user_id:req.user!.userId},include:{status_history:true,evidence:true}});if(!c)return res.status(404).json({success:false});const support=await caseSupport(c);const verifiedPhotos=[];for(const photo of c.evidence)if(await finalizedEvidence([photo]))verifiedPhotos.push(photo);res.set('Cache-Control','private, no-store');return res.json({success:true,data:{text:followUpText({...c,evidence:verifiedPhotos},support,lang,includeSupport)}});}catch(e){next(e);}}
