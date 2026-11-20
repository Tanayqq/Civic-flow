import {Response,NextFunction} from 'express';
import {z} from 'zod';
import {Prisma} from '@prisma/client';
import {prisma} from '../../infrastructure/db';
import {env} from '../../config/env';
import {AuthenticatedRequest} from '../../middleware/auth.middleware';
export function nearbyRadius(accuracy=0){return env.NEARBY_RADIUS_METERS+Math.min(100,Math.max(0,accuracy));}
export async function nearbyCases(req:AuthenticatedRequest,res:Response,next:NextFunction){try{
 const coordinate=z.string().trim().min(1).transform(Number).pipe(z.number().finite());
 const q=z.object({lat:coordinate.pipe(z.number().min(-90).max(90)),lng:coordinate.pipe(z.number().min(-180).max(180)),accuracy:z.coerce.number().finite().min(0).max(5000).default(0),issueType:z.string().max(100).optional(),excludeId:z.string().max(200).optional()}).parse(req.query);
 const radius=nearbyRadius(q.accuracy);
 const rows=await prisma.$queryRaw<any[]>(Prisma.sql`
 SELECT c.id,c.created_at,c.status,ic.name_en,ic.name_kn,
 (SELECT e.id FROM "Evidence" e WHERE e.complaint_id=c.id ORDER BY e.created_at,e.id LIMIT 1) AS evidence_id
 FROM "Complaint" c JOIN "IssueCategory" ic ON c.category_id=ic.category_id
 LEFT JOIN LATERAL (SELECT a.metadata->>'outcome' AS outcome FROM "AuditLog" a WHERE a.entity_id=c.id AND a.user_id=${req.user!.userId} AND a.action='citizen_follow_up' AND a.metadata->>'outcome'<>'FOLLOW_UP_SENT' ORDER BY a.created_at DESC,a.id DESC LIMIT 1) last_update ON true
 WHERE c.user_id=${req.user!.userId} AND c.status IN ('DRAFT','READY_TO_FILE','FILED_BY_CITIZEN','OFFICIAL_REFERENCE_RECORDED','SUBMITTED')
 AND last_update.outcome IS DISTINCT FROM 'CLOSED'
 AND (${q.excludeId||''}='' OR c.id<>${q.excludeId||''})
 AND (${q.issueType||''}='' OR ic.code=${q.issueType||''})
 AND ST_DWithin(ST_SetSRID(ST_MakePoint(c.location_lng,c.location_lat),4326)::geography,ST_SetSRID(ST_MakePoint(${q.lng},${q.lat}),4326)::geography,${radius})
 ORDER BY ST_Distance(ST_SetSRID(ST_MakePoint(c.location_lng,c.location_lat),4326)::geography,ST_SetSRID(ST_MakePoint(${q.lng},${q.lat}),4326)::geography),c.created_at DESC LIMIT 5`);
 res.set('Cache-Control','private, no-store');return res.json({success:true,data:{nearby:rows,duplicates:rows,count:rows.length,radiusMeters:radius}});
}catch(e){next(e);}}
