import {Router} from 'express';
import {z} from 'zod';
import rateLimit from 'express-rate-limit';
import {env} from '../../config/env';
import {prisma} from '../../infrastructure/db';
import {authMiddleware} from '../../middleware/auth.middleware';
export function privacyContact(value:unknown){const result=z.string().trim().email().safeParse(value);return result.success?result.data:null;}
export const privacyRouter=Router();
privacyRouter.get('/privacy',(_req,res)=>{res.set('Cache-Control','no-store');res.json({success:true,data:{contactEmail:privacyContact(env.CONTACT_EMAIL)}});});
privacyRouter.post('/product-metrics',rateLimit({windowMs:60000,max:20,standardHeaders:true,legacyHeaders:false}),async(req,res,next)=>{try{
 const {event}=z.object({event:z.enum(['trust_from_signup','nearby_follow_up','nearby_continue','nearby_resume_draft'])}).strict().parse(req.body);
 if(event!=='trust_from_signup'){let allowed=false;authMiddleware(req,res,()=>{allowed=true;});if(!allowed)return;}
 const day=new Date().toISOString().slice(0,10);await prisma.productMetric.upsert({where:{day_event:{day,event}},create:{day,event,count:1},update:{count:{increment:1}}});return res.json({success:true});
}catch(e){next(e);}});
