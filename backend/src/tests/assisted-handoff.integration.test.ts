import { Prisma } from '@prisma/client';
import { reviewedEvidence } from './evidence-fixtures';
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
    await prisma.submissionChannel.create({data:{...reviewedEvidence('https://sample.example.invalid/form'),channel_id:channelId,authority_id:authorityId,method:'manual',endpoint_ref:'https://sample.example.invalid/form',supported_issue_types:[code],link_checked_at:date,evidence_ref:'SAMPLE screenshot',exact_category_label:'SAMPLE official flooring category',...source}});
    await prisma.submissionChannel.create({data:{...reviewedEvidence('https://sample.example.invalid/other'),channel_id:channelId+'-other',authority_id:authorityId,method:'manual',endpoint_ref:'https://sample.example.invalid/other',supported_issue_types:[code],link_checked_at:date,evidence_ref:'SAMPLE screenshot',exact_category_label:'SAMPLE official flooring category',...source}});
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

  it('allows explicit identity-only choice with an unverified directory parent and zero scope rules',async()=>{
    const intakeId=channelId+'-directory';
    const question={id:'premises',text:{en:'SAMPLE premises?',kn:'ಮಾದರಿ'},options:[
      {value:'railway_station',en:'SAMPLE Indian Railways station',kn:'ಮಾದರಿ',requires_manual_check:true,requires_station_confirmation:true},
      {value:'public_road',en:'SAMPLE road',kn:'ಮಾದರಿ',requires_manual_check:false,requires_station_confirmation:false},
      {value:'other_compound',en:'SAMPLE another facility',kn:'ಮಾದರಿ',requires_manual_check:true,requires_station_confirmation:false},
      {value:'unsure',en:'SAMPLE unsure',kn:'ಮಾದರಿ',requires_manual_check:true,requires_station_confirmation:false}]};
    await prisma.issueCategory.update({where:{category_id:categoryId},data:{routing_questions:[question]}});
    await prisma.submissionChannel.create({data:{...reviewedEvidence('https://sample.example.invalid/system'),intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED',channel_id:intakeId,authority_id:authorityId,method:'official_intake',endpoint_ref:'https://sample.example.invalid/system',supported_issue_types:[code],link_checked_at:date,evidence_ref:'SAMPLE system identity',exact_category_label:null,...source}});
    await prisma.authority.update({where:{authority_id:authorityId},data:{verification_status:'UNVERIFIED'}});
    expect(await prisma.intakeRule.count({where:{channel_id:intakeId}})).toBe(0);
    for(const value of ['railway_station','public_road','other_compound','unsure']){
      const option=question.options.find(o=>o.value===value)!;
      await prisma.complaint.update({where:{id:complaintId},data:{status:'DRAFT',routing_evidence:Prisma.DbNull,station_code:null,station_confirmation:undefined,routing_answers:[{questionId:'premises',value,question:question.text,answer:{en:option.en,kn:option.kn},source:'citizen_reported'}]}});
      const unselected=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie);expect(unselected.body.data.handoffPackage.channelId).toBeNull();expect(unselected.body.data.handoffPackage.canOpen).toBe(false);
      const response=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:intakeId});
      expect(response.status).toBe(200);expect(response.body.data.handoffPackage.canOpen).toBe(true);expect(response.body.data.handoffPackage.citizenChoice).toBe(true);expect(response.body.data.handoffPackage.intakeScopeStatus).toBe('NOT_ESTABLISHED');expect(response.body.data.handoffPackage.ownershipStatus).toBe('NOT_ESTABLISHED');expect(response.body.data.handoffPackage.resolutionType).toBe('NEEDS_MANUAL_CHECK');
      if(value==='railway_station'){
        expect(response.body.data.handoffPackage.resolutionType).toBe('NEEDS_MANUAL_CHECK');
        expect(response.body.data.handoffPackage.fullText).not.toContain('Official category:');
        const opened=await request(app).post(`/api/complaints/${complaintId}/handoff-opened`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','SAMPLE-directory-open').send({channelId:intakeId,consent:true});
        expect(opened.status).toBe(200);expect(opened.body.data.complaint.status).toBe('READY_TO_FILE');expect(opened.body.data.complaint.routing_confidence).toBe('MANUAL_CHECK');
      }
    }
    await prisma.complaint.update({where:{id:complaintId},data:{routing_answers:[{questionId:'premises',value:'railway_station',question:question.text,answer:{en:'FORGED',kn:'ಮಾದರಿ'},source:'citizen_reported'}]}});
    const stale=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:intakeId});expect(stale.body.data.handoffPackage.canOpen).toBe(true);expect(stale.body.data.handoffPackage.citizenChoice).toBe(true);expect(stale.body.data.handoffPackage.resolutionType).toBe('NEEDS_MANUAL_CHECK');
    await prisma.issueCategory.update({where:{category_id:categoryId},data:{routing_questions:[]}});
  });

  it('offers a civic directory only by explicit choice and hides inactive or unsupported records',async()=>{
    const civicId=channelId+'-civic';
    await prisma.authority.update({where:{authority_id:authorityId},data:{type:'CIVIC_INTAKE_DIRECTORY',name:'SAMPLE Bengaluru official system',verification_status:'UNVERIFIED'}});
    await prisma.submissionChannel.create({data:{...reviewedEvidence('https://sample.example.invalid/citizen-login'),...source,channel_id:civicId,authority_id:authorityId,method:'official_intake',endpoint_ref:'https://sample.example.invalid/citizen-login',supported_issue_types:[code],directory_region:'Bengaluru',intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED',exact_category_label:null}});
    await prisma.complaint.update({where:{id:complaintId},data:{status:'DRAFT',routing_evidence:Prisma.DbNull,routing_answers:[]}});
    const unselected=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie);
    expect(unselected.body.data.channels.some((c:any)=>c.channelId===civicId)).toBe(false);
    expect(unselected.body.data.directoryRegions).toContain('Bengaluru');
    // A national portal is offered after every local place, and only once the citizen picks it.
    const nationalId=civicId+'-india',localId=civicId+'-zzz',local=await prisma.submissionChannel.findUniqueOrThrow({where:{channel_id:civicId}});
    await prisma.submissionChannel.createMany({data:[[nationalId,'India'],[localId,'SAMPLE Zcity']].map(([channel_id,directory_region])=>({...local,supported_issue_types:[code],channel_id,directory_region}))});
    const withNational=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie);
    expect(withNational.body.data.directoryRegions.slice(-2)).toEqual(['SAMPLE Zcity','India']);
    expect(withNational.body.data.channels.some((c:any)=>c.channelId===nationalId)).toBe(false);
    const national=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:nationalId,directoryRegion:'India'});
    expect(national.body.data.handoffPackage).toMatchObject({canOpen:true,citizenChoice:true,resolutionType:'NEEDS_MANUAL_CHECK',authorityName:''});
    await prisma.submissionChannel.deleteMany({where:{channel_id:{in:[nationalId,localId]}}});
    for(const region of [undefined,'SAMPLE other city']) {
      const q:any={channelId:civicId};if(region)q.directoryRegion=region;
      const blocked=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query(q);
      expect(blocked.body.data.handoffPackage.canOpen).toBe(false);
      const open=await request(app).post(`/api/complaints/${complaintId}/handoff-opened`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','SAMPLE-wrong-region-'+String(region)).send({...q,lang:'en',consent:true});
      expect(open.status).toBe(409);
    }
    expect(unselected.body.data.handoffPackage.channelId).toBeNull();
    const selected=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:civicId,directoryRegion:'Bengaluru'});
    expect(selected.body.data.handoffPackage).toMatchObject({canOpen:true,citizenChoice:true,resolutionType:'NEEDS_MANUAL_CHECK',ownershipStatus:'NOT_ESTABLISHED',authorityName:''});
    expect((await prisma.complaint.findUnique({where:{id:complaintId}}))?.status).toBe('DRAFT');
    const opened=await request(app).post(`/api/complaints/${complaintId}/handoff-opened`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','SAMPLE-civic-open').send({channelId:civicId,lang:'en',consent:true,directoryRegion:'Bengaluru'});
    expect(opened.status).toBe(200);expect(opened.body.data.complaint.status).toBe('READY_TO_FILE');
    expect(opened.body.data.complaint.routing_evidence.citizen_choice).toMatchObject({directory_region:'Bengaluru',geography_source:'citizen_reported',scope_confirmed:false});
    const stale=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie);
    expect(stale.body.data.handoffPackage.canOpen).toBe(false);
    await prisma.submissionChannel.update({where:{channel_id:civicId},data:{active:false}});
    const inactive=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:civicId,directoryRegion:'Bengaluru'});
    expect(inactive.body.data.handoffPackage.canOpen).toBe(false);
    await prisma.submissionChannel.update({where:{channel_id:civicId},data:{active:true,supported_issue_types:['SAMPLE_different_category']}});
    const unsupported=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query({channelId:civicId,directoryRegion:'Bengaluru'});
    expect(unsupported.body.data.channels.some((c:any)=>c.channelId===civicId)).toBe(false);
    expect(unsupported.body.data.handoffPackage.canOpen).toBe(false);
  });


 it('saves private citizen follow-ups idempotently without changing official status',async()=>{
  const url=`/api/complaints/${complaintId}/follow-ups`,body={outcome:'STILL_THERE',notes:'SAMPLE observation',reminderOptIn:true};
  const send=(b:any=body,k='SAMPLE-follow-up',c=cookie)=>request(app).post(url).set('Cookie',c).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',k).send(b);
  expect((await request(app).post(url).send(body)).status).toBe(401);
  expect((await send(body,'other',otherCookie)).status).toBe(404);
  await prisma.complaint.update({where:{id:complaintId},data:{status:'DRAFT'}});
  await prisma.statusHistory.deleteMany({where:{complaint_id:complaintId,status:'FILED_BY_CITIZEN'}});
  expect((await send()).status).toBe(409);
  await prisma.complaint.update({where:{id:complaintId},data:{status:'FILED_BY_CITIZEN'}});
  expect((await send({...body,evidenceId:'foreign-photo'},'invalid-photo')).status).toBe(409);
  expect((await send()).status).toBe(201);expect((await send()).body.data.idempotent_replay).toBe(true);
  expect((await send({...body,outcome:'FIXED'})).status).toBe(409);
  const c=await prisma.complaint.findUniqueOrThrow({where:{id:complaintId}});expect(c.status).toBe('FILED_BY_CITIZEN');expect(c.followup_due_at).not.toBeNull();
  const detail=await request(app).get(`/api/complaints/${complaintId}`).set('Cookie',cookie);expect(detail.body.data.complaint.follow_ups).toHaveLength(1);
  expect((await send({...body,outcome:'FIXED'},'fixed')).status).toBe(201);
  expect((await prisma.complaint.findUniqueOrThrow({where:{id:complaintId}})).followup_due_at).toBeNull();
 });

 it('publishes only consented coarse text, counts one observation per other account, and supports revocation',async()=>{
 const base=`/api/complaints/${complaintId}/share`,body={summary:'Litter beside a public bin',area:'Sample neighbourhood',consent:true};
 const post=(url:string,b:any,k:string,c=cookie)=>request(app).post(url).set('Cookie',c).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',k).send(b);
 expect((await post(base,body,'not-owner',otherCookie)).status).toBe(404);
 expect((await post(base,{...body,consent:false},'no-consent')).status).toBe(400);
 expect((await post(base,{...body,summary:'Contact 9876543210'},'private')).status).toBe(400);
 const made=await post(base,body,'share-one');expect(made.status).toBe(200);const token=made.body.data.token;expect(token).toMatch(/^[a-f0-9]{64}$/);
 expect((await post(base,body,'share-one')).body.data.token).toBe(token);
 const url=`/api/shared/${token}`;
 const page=await request(app).get(url);expect(page.headers['cache-control']).toBe('no-store');expect(Object.keys(page.body.data).sort()).toEqual(['area','counts','expiresAt','publishedAt','summary']);
 expect(JSON.stringify(page.body)).not.toContain(complaintId);expect(JSON.stringify(page.body)).not.toContain(userId);
 expect((await request(app).post(url+'/observe').send({answer:'OBSERVED'})).status).toBe(401);
 expect((await post(url+'/observe',{answer:'OBSERVED'},'owner')).status).toBe(409);
 expect((await post(url+'/observe',{answer:'OBSERVED'},'once',otherCookie)).status).toBe(200);
 expect((await post(url+'/observe',{answer:'OBSERVED'},'once',otherCookie)).status).toBe(200);
 expect((await post(url+'/observe',{answer:'APPEARS_FIXED'},'change',otherCookie)).status).toBe(200);
 // Replaying an old request cannot overwrite the newer observation.
 await post(url+'/observe',{answer:'OBSERVED'},'once',otherCookie);
 expect((await request(app).get(url)).body.data.counts).toEqual({OBSERVED:0,APPEARS_FIXED:1,CANNOT_CONFIRM:0});
 expect((await post(base+'/revoke',{},'revoke')).status).toBe(200);expect((await request(app).get(url)).status).toBe(404);
 expect((await post(url+'/observe',{answer:'OBSERVED'},'late',otherCookie)).status).toBe(404);
 const expired=await post(base,body,'share-expiry');await prisma.auditLog.update({where:{id:expired.body.data.token},data:{created_at:new Date(Date.now()-31*86400000)}});expect((await request(app).get(`/api/shared/${expired.body.data.token}`)).status).toBe(404);
 });

 it('opens a factual follow-up through verified gates without changing filing state or implying it was sent',async()=>{
  // Restore this SAMPLE fixture after the preceding directory-type test.
  await prisma.authority.update({where:{authority_id:authorityId},data:{type:'SAMPLE',verification_status:'VERIFIED'}});
  await prisma.complaint.update({where:{id:complaintId},data:{status:'FILED_BY_CITIZEN',official_reference:'SAMPLE-follow-up-ref'}});
  const send=(body:any,key:string)=>request(app).post(`/api/complaints/${complaintId}/follow-ups`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',key).send(body);
  expect((await send({outcome:'NOT_OURS',notes:'Office declined',office:'Sample office',replyDate:'2026-10-20',reminderOptIn:false},'not-ours')).status).toBe(201);
  expect((await send({outcome:'CLOSED',notes:'',reminderOptIn:false},'bad-close')).status).toBe(409);
  const detail=await request(app).get(`/api/complaints/${complaintId}`).set('Cookie',cookie);expect(detail.body.data.complaint.case_next_step).toBe('notOurs');
  const packUrl=`/api/complaints/${complaintId}/follow-up-pack`;
  expect((await request(app).get(packUrl).set('Cookie',otherCookie)).status).toBe(404);
  const pack=await request(app).get(packUrl).set('Cookie',cookie);expect(pack.status).toBe(200);expect(pack.body.data.text).toContain('SAMPLE-follow-up-ref');expect(pack.body.data.text).toContain('Sample office');
  await prisma.complaint.update({where:{id:complaintId},data:{official_reference:null}});
  const query={channelId,purpose:'follow_up'};
  expect((await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query(query)).body.data.handoffPackage.canOpen).toBe(false);
  await prisma.complaint.update({where:{id:complaintId},data:{official_reference:'SAMPLE-follow-up-ref'}});
  await prisma.submissionChannel.update({where:{channel_id:channelId},data:{max_chars:40}});
  try{const limited=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query(query);expect(limited.body.data.handoffPackage.canOpen).toBe(false);expect(limited.body.data.handoffPackage.maxChars,JSON.stringify(limited.body.data)).toBe(40);expect(limited.body.data.handoffPackage.shortText).toBeNull();expect(limited.body.data.handoffPackage.fullText).toContain('SAMPLE-follow-up-ref');}finally{await prisma.submissionChannel.update({where:{channel_id:channelId},data:{max_chars:null}});}
  const body={channelId,purpose:'follow_up',includeSupport:'false',lang:'en',consent:true};
  const opened=await request(app).post(`/api/complaints/${complaintId}/handoff-opened`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key','sample-follow-up-open').send(body);
  expect(opened.status,JSON.stringify(opened.body)).toBe(200);expect(opened.body.data.complaint.status).toBe('FILED_BY_CITIZEN');expect(opened.body.data.handoffPackage.fullText).toContain('Sample office');
  // An unrelated pending upload is omitted; it must not block following up on a filed case.
  const pending=await prisma.evidence.create({data:{complaint_id:complaintId,file_path:'SAMPLE-pending',file_size:1,mime_type:'image/jpeg',server_sha256:'pending'}});
  try{const valid=await request(app).get(`/api/complaints/${complaintId}/handoff`).set('Cookie',cookie).query(query);expect(valid.body.data.handoffPackage.canOpen).toBe(true);expect(valid.body.data.handoffPackage.fullText).not.toContain('pending');}finally{await prisma.evidence.delete({where:{id:pending.id}});}

  expect(await prisma.auditLog.count({where:{entity_id:complaintId,action:'follow_up_opened'}})).toBe(1);
  expect(await prisma.auditLog.count({where:{entity_id:complaintId,action:'citizen_follow_up',metadata:{path:['outcome'],equals:'FOLLOW_UP_SENT'}}})).toBe(0);
  await send({outcome:'FIXED',notes:'Looks fixed to me',reminderOptIn:false},'looks-fixed');
  expect((await send({outcome:'CLOSED',notes:'Closing my own record',reminderOptIn:false},'close-own')).status).toBe(201);
  expect((await prisma.complaint.findUniqueOrThrow({where:{id:complaintId}})).status).toBe('FILED_BY_CITIZEN');
 });
});
