import crypto from 'crypto';
import {env} from '../../config/env';
import {isDeepStrictEqual} from 'util';
import {Router} from 'express';
import rateLimit from 'express-rate-limit';
import {z} from 'zod';
import {prisma} from '../../infrastructure/db';
import {authMiddleware,AuthenticatedRequest} from '../../middleware/auth.middleware';
const digest=(v:unknown)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
// Format guard only: the citizen must also review the preview for names or precise addresses.
const publicText=(max:number)=>z.string().trim().min(3).max(max).refine(v=>!/[\r\n]|https?:|www\.|@|\d{5,}|\d+\.\d+|[<>]/i.test(v),'Remove contact details, links or coordinates');
export const shareSchema=z.object({summary:publicText(180),area:publicText(60),consent:z.literal(true)}).strict();
const answerSchema=z.object({answer:z.enum(['OBSERVED','APPEARS_FIXED','CANNOT_CONFIRM'])}).strict();
const key=(req:any)=>z.string().min(1).max(200).parse(req.get('Idempotency-Key'));
export const communityRouter=Router();
communityRouter.use(['/shared','/complaints/:id/share'],(_req,res,next)=>{res.set({'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'});next();});
communityRouter.use(['/shared','/complaints/:id/share'],rateLimit({windowMs:60000,max:40,standardHeaders:true,legacyHeaders:false}));
communityRouter.post('/complaints/:id/share',authMiddleware as any,async(req:any,res,next)=>{try{
 const body=shareSchema.parse(req.body),id=crypto.createHmac('sha256',env.JWT_SECRET).update(JSON.stringify(['community_share',req.user.userId,req.params.id,key(req)])).digest('hex');
 const result=await prisma.$transaction(async tx=>{
  const c=await tx.complaint.findFirst({where:{id:req.params.id,user_id:req.user.userId},include:{status_history:true}});
  if(!c)return null;
  if(!['FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED'].includes(c.status)&&!c.status_history.some(h=>h.status==='FILED_BY_CITIZEN'))return false;
  // Serialize creation/revocation on this complaint; new publication replaces the old link.
  await tx.complaint.update({where:{id:c.id},data:{updated_at:new Date()}});
  const old=await tx.auditLog.findUnique({where:{id}});if(old){if(!isDeepStrictEqual(old.metadata,body))throw Object.assign(new Error('Key conflict'),{statusCode:409});return old;}
  await tx.auditLog.updateMany({where:{entity:'community_share',entity_id:c.id,user_id:req.user.userId,action:'share_live'},data:{action:'share_revoked'}});
  return tx.auditLog.create({data:{id,user_id:req.user.userId,entity:'community_share',entity_id:c.id,action:'share_live',metadata:body}});
 });if(!result)return res.status(result===null?404:409).json({success:false});return res.json({success:true,data:{token:result.id,active:result.action==='share_live'}});
}catch(e){next(e);}});
communityRouter.post('/complaints/:id/share/revoke',authMiddleware as any,async(req:any,res,next)=>{try{key(req);const c=await prisma.complaint.findFirst({where:{id:req.params.id,user_id:req.user.userId}});if(!c)return res.status(404).json({success:false});await prisma.$transaction(async tx=>{await tx.complaint.update({where:{id:c.id},data:{updated_at:new Date()}});await tx.auditLog.updateMany({where:{entity:'community_share',entity_id:c.id,user_id:req.user.userId,action:'share_live'},data:{action:'share_revoked'}});});return res.json({success:true});}catch(e){next(e);}});
async function live(token:string){const row=await prisma.auditLog.findFirst({where:{id:token,entity:'community_share',action:'share_live'}});return row&&Date.now()-row.created_at.getTime()<30*86400000?row:null;}
communityRouter.get('/shared/:token',async(req,res,next)=>{try{const token=tokenSchema.parse(req.params.token),row=await live(token);if(!row)return res.status(404).json({success:false});const m=row.metadata as any;const counts:Record<string,number>={};for(const answer of ['OBSERVED','APPEARS_FIXED','CANNOT_CONFIRM'])counts[answer]=await prisma.auditLog.count({where:{entity:'community_observation',entity_id:token,action:'community_observation',metadata:{path:['answer'],equals:answer}}});return res.json({success:true,data:{summary:m.summary,area:m.area,publishedAt:row.created_at,expiresAt:new Date(row.created_at.getTime()+30*86400000),counts}});}catch(e){next(e);}});
communityRouter.post('/shared/:token/observe',authMiddleware as any,async(req:any,res,next)=>{try{
 const token=tokenSchema.parse(req.params.token),body=answerSchema.parse(req.body),requestId=digest(['observation_request',token,req.user.userId,key(req)]);const row=await live(token);if(!row)return res.status(404).json({success:false});if(row.user_id===req.user.userId)return res.status(409).json({success:false,error:{code:'OWNER_OBSERVATION_NOT_ALLOWED'}});
 const id=digest(['community_observation',token,req.user.userId]);await prisma.$transaction(async tx=>{await tx.complaint.update({where:{id:row.entity_id!},data:{updated_at:new Date()}});const old=await tx.auditLog.findUnique({where:{id:requestId}});if(old){if(!isDeepStrictEqual(old.metadata,body))throw Object.assign(new Error('Key conflict'),{statusCode:409});return;}await tx.auditLog.upsert({where:{id},create:{id,user_id:req.user.userId,entity:'community_observation',entity_id:token,action:'community_observation',metadata:body},update:{metadata:body,created_at:new Date()}});await tx.auditLog.create({data:{id:requestId,user_id:req.user.userId,entity:'community_observation_request',entity_id:token,action:'observation_request',metadata:body}});});return res.json({success:true});
}catch(e){next(e);}});
communityRouter.post('/shared/:token/report',authMiddleware as any,async(req:any,res,next)=>{try{const token=tokenSchema.parse(req.params.token);key(req);if(!await live(token))return res.status(404).json({success:false});const id=digest(['share_report',token,req.user.userId]);await prisma.auditLog.upsert({where:{id},create:{id,user_id:req.user.userId,entity:'community_report',entity_id:token,action:'privacy_report'},update:{}});if(await prisma.auditLog.count({where:{entity:'community_report',entity_id:token}})>=3)await prisma.auditLog.updateMany({where:{id:token,action:'share_live'},data:{action:'share_revoked'}});return res.json({success:true});}catch(e){next(e);}});
