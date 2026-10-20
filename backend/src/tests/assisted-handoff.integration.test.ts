import { beforeAll,afterAll,beforeEach,describe,it,expect,vi } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { actionableChannel } from '../modules/complaint/assisted-handoff';
import { checkRecordErrors } from '../scripts/validate-seed-data';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import { storageProvider } from '../infrastructure/providers/storage.provider';

// SAMPLE fixtures exercise production gates locally; no real authority claim or portal request.
describe('assisted handoff authenticated HTTP/database integration',()=>{
  const suffix=`${Date.now()}`;const categoryId=`SAMPLE-handoff-cat-${suffix}`,authorityId=`SAMPLE-handoff-authority-${suffix}`,channelId=`SAMPLE-handoff-channel-${suffix}`;
  const code=`SAMPLE-handoff-${suffix}`,date=new Date().toISOString().slice(0,10);let userId:string,cookie:string,complaintId:string,otherUserId:string,otherCookie:string;
  const source={verification_status:'VERIFIED',source:'https://sample.example.invalid/evidence',verification_date:date,verified_by:'Sample Reviewer'};
  const bytes=Buffer.from([255,216,255,0,0,0,0,0]);
  beforeAll(async()=>{
    await prisma.issueCategory.create({data:{category_id:categoryId,code,name_en:'SAMPLE flooring',name_kn:'ಮಾದರಿ',description_en:'SAMPLE',description_kn:'ಮಾದರಿ',icon:'sample',regional_availability:[],routing_questions:[],...source,verification_status:'SAMPLE'}});
    await prisma.authority.create({data:{authority_id:authorityId,name:'SAMPLE manual choice',type:'SAMPLE',contact_ref:'SAMPLE',official_website:source.source,...source}});
    await prisma.submissionChannel.create({data:{channel_id:channelId,authority_id:authorityId,method:'manual',endpoint_ref:'https://sample.example.invalid/form',supported_issue_types:[code],link_checked_at:date,evidence_ref:'SAMPLE screenshot',exact_category_label:'SAMPLE official flooring category',...source}});
    await prisma.submissionChannel.create({data:{channel_id:channelId+'-other',authority_id:authorityId,method:'manual',endpoint_ref:'https://sample.example.invalid/other',supported_issue_types:[code],link_checked_at:date,evidence_ref:'SAMPLE screenshot',exact_category_label:'SAMPLE official flooring category',...source}});
    await prisma.submissionChannel.create({data:{channel_id:channelId+'-unverified',authority_id:authorityId,method:'manual',endpoint_ref:'https://sample.example.invalid/unverified',supported_issue_types:[code],...source,verification_status:'UNVERIFIED'}});
    const second=await request(app).post('/api/auth/register').send({email:`handoff-other-${suffix}@example.com`,password:'CivicFlowPass123!',name:'Sample Other Citizen',consentGiven:true});expect(second.status).toBe(201);otherUserId=second.body.data.user.id;otherCookie=second.headers['set-cookie'].find((s:string)=>s.startsWith('token=')).split(';')[0];
    const registered=await request(app).post('/api/auth/register').send({email:`handoff-${suffix}@example.com`,password:'CivicFlowPass123!',name:'Sample Citizen',consentGiven:true});
    expect(registered.status).toBe(201);userId=registered.body.data.user.id;cookie=registered.headers['set-cookie'].find((s:string)=>s.startsWith('token=')).split(';')[0];
    const saved=await request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').send({categoryId,description:'SAMPLE damaged flooring reported',locationLat:13,locationLng:77,routingAnswers:[]});
    expect(saved.status).toBe(201);complaintId=saved.body.data.complaint.id;
    await prisma.evidence.create({data:{complaint_id:complaintId,file_path:'SAMPLE-object',file_size:bytes.length,mime_type:'image/jpeg',server_sha256:crypto.createHash('sha256').update(bytes).digest('hex')}});
  });
  beforeEach(()=>{vi.restoreAllMocks();vi.spyOn(storageProvider,'getFileBuffer').mockResolvedValue(bytes);});
  afterAll(async()=>{vi.restoreAllMocks();if(userId)await prisma.user.delete({where:{id:userId}});if(otherUserId)await prisma.user.delete({where:{id:otherUserId}});await prisma.authority.deleteMany({where:{authority_id:authorityId}});await prisma.issueCategory.deleteMany({where:{category_id:categoryId}});});
  it('GET requires login and owns the draft, cannot mutate status, and is never cached',async()=>{
    const unauthorized=await request(app).get(`/api/complaints/${complaintId}/handoff`);expect(unauthorized.status).toBe(401);expect(unauthorized.headers['cache-control']).toBe('private, no-store');
    const fixture=await prisma.submissionChannel.findUniqueOrThrow({where:{channel_id:channelId},include:{authority:true}});expect(actionableChannel(fixture),JSON.stringify(checkRecordErrors('channel',fixture,'channel_id',true))).toBe(true);expect(checkRecordErrors('authority',fixture.authority,'authority_id',true)).toEqual([]);
    const fetched=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId,lang:'kn'});
    expect(fetched.status).toBe(200);expect(fetched.body.data.handoffPackage.resolutionType).toBe('NEEDS_MANUAL_CHECK');expect(fetched.body.data.handoffPackage.citizenChoice,JSON.stringify(fetched.body)).toBe(true);expect(fetched.body.data.handoffPackage.canOpen, JSON.stringify(fetched.body)).toBe(true);expect(fetched.body.data.handoffOpened).toBe(false);
    expect((await prisma.complaint.findUniqueOrThrow({where:{id:complaintId}})).status).toBe('DRAFT');
    const other=await request(app).get('/api/complaints/does-not-exist/handoff').set('Cookie',cookie);expect(other.status).toBe(404);
  });
  it('cookie writes require CSRF and explicit consent; repeated open is idempotent and preserves honest manual choice',async()=>{
    const base=`/api/complaints/${complaintId}/handoff-opened`,body={channelId,lang:'en',consent:true,reminderOptIn:true};
    expect((await request(app).post(base).set('Cookie',cookie).set('Idempotency-Key','sample-open').send(body)).status).toBe(403);
    const opened=await request(app).post(base).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','sample-open').send(body);expect(opened.status).toBe(200);
    const replay=await request(app).post(base).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','sample-open').send(body);expect(replay.status).toBe(200);expect(replay.body.data.idempotent_replay).toBe(true);
    const c=await prisma.complaint.findUniqueOrThrow({where:{id:complaintId},include:{status_history:true}});expect(c.status).toBe('READY_TO_FILE');expect(c.routing_confidence).toBe('MANUAL_CHECK');expect((c.routing_evidence as any).resolution_type).toBe('NEEDS_MANUAL_CHECK');expect(c.status_history.filter(h=>h.status==='READY_TO_FILE')).toHaveLength(1);expect(c.followup_reminder_opt_in).toBe(true);
    const fetched=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie);expect(fetched.body.data.handoffOpened).toBe(true);
    const filed=await request(app).post(`/api/complaints/${complaintId}/mark-filed`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest');expect(filed.body.data.complaint.status).toBe('FILED_BY_CITIZEN');
  });
  it('hides another citizen complaint from GET, opening attempts and link reports',async()=>{
    expect((await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',otherCookie)).status).toBe(404);
    for(const [path,body] of [['handoff-opened',{channelId,consent:true}],['handoff-link-problem',{channelId}]] as const){
      const result=await request(app).post(`/api/complaints/${complaintId}/${path}`).set('Cookie',otherCookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','other-owner').send(body);expect(result.status).toBe(404);
    }
  });
  it('records link reports idempotently, rejects key conflicts and hides unknown or unverified candidates',async()=>{
    const url=`/api/complaints/${complaintId}/handoff-link-problem`;
    const report=(id:string,key='report-key')=>request(app).post(url).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',key).send({channelId:id});
    expect((await request(app).post(url).set('Cookie',cookie).set('Idempotency-Key','csrf-report').send({channelId})).status).toBe(403);
    expect((await report(channelId)).status).toBe(200);expect((await report(channelId)).status).toBe(200);
    expect(await prisma.auditLog.count({where:{entity_id:complaintId,action:'handoff_link_problem'}})).toBe(1);
    expect((await report(channelId+'-other')).status).toBe(409);
    expect((await report('unknown-channel','unknown')).status).toBe(404);
    expect((await report(channelId+'-unverified','unverified')).status).toBe(404);
  });

});
