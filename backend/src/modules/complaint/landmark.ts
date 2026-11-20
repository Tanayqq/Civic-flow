import crypto from 'crypto';
import {Response,NextFunction} from 'express';
import {z} from 'zod';
import {isDeepStrictEqual} from 'util';
import {prisma} from '../../infrastructure/db';
import {AuthenticatedRequest} from '../../middleware/auth.middleware';
export const landmarkSchema=z.string().trim().max(200).refine(v=>![...v].some(c=>c.charCodeAt(0)<32||c==='<'||c==='>'),'Use a single line of plain text').nullable().optional().transform(v=>v||null);
export async function saveLandmark(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
 const {landmark}=z.object({landmark:landmarkSchema}).strict().parse(req.body),key=z.string().min(1).max(200).parse(req.get('Idempotency-Key'));
 const id=crypto.createHash('sha256').update(JSON.stringify(['landmark',req.user!.userId,req.params.id,key])).digest('hex');
 const result=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "Complaint" WHERE id=${req.params.id} AND user_id=${req.user!.userId} FOR UPDATE`;
  const c=await tx.complaint.findFirst({where:{id:req.params.id,user_id:req.user!.userId},include:{status_history:true}});if(!c)return null;
  const previous=await tx.auditLog.findUnique({where:{id}});if(previous){if(!isDeepStrictEqual((previous.metadata as any)?.landmark,landmark))throw Object.assign(new Error('Key conflict'),{statusCode:409});return c;}
  const addedLater=['FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED','SUBMITTED'].includes(c.status)||c.status_history.some(e=>e.status==='FILED_BY_CITIZEN');
  const updated=await tx.complaint.update({where:{id:c.id},data:{landmark}});
  await tx.auditLog.create({data:{id,user_id:req.user!.userId,entity:'complaint',entity_id:c.id,action:'landmark_changed',metadata:{landmark,addedLater}}});return updated;
 });if(!result)return res.status(404).json({success:false});return res.json({success:true,data:{complaint:result}});
}catch(e){next(e);}}
