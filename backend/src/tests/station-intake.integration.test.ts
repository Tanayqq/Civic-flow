import { reviewedEvidence } from './evidence-fixtures';
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import { storageProvider } from '../infrastructure/providers/storage.provider';

// SAMPLE-only local fixtures. These records do not assert any real station or owner.
describe('reviewed station intake API/database path',()=>{
  const suffix=Date.now().toString();const stationCode=`S${suffix}`;const authorityId=`SAMPLE-intake-${suffix}`;
  const channelId=`SAMPLE-channel-${suffix}`;const ruleId=`SAMPLE-rule-${suffix}`;const categoryId=`SAMPLE-cat-${suffix}`;
  const issueType=`SAMPLE_${suffix}`;let userId:string;let cookie:string;
  const source={verification_status:'VERIFIED',source:'https://official.example.invalid/SAMPLE',verification_date:new Date().toISOString().slice(0,10),verified_by:'Sample Reviewer'};
  const photo=Buffer.from([0xff,0xd8,0xff,0,0,0,0,0]);
  const answers=[{questionId:'premises',value:'railway_station'}];
  beforeAll(async()=>{
    await prisma.authority.create({data:{authority_id:authorityId,name:'SAMPLE national intake',type:'SAMPLE_INTAKE',official_website:source.source,contact_ref:'SAMPLE',...source}});
    await prisma.submissionChannel.create({data:{...reviewedEvidence('https://official.example.invalid/SAMPLE-form'),channel_id:channelId,authority_id:authorityId,method:'manual',endpoint_ref:'https://official.example.invalid/SAMPLE-form',supported_issue_types:[issueType],active:true,link_checked_at:source.verification_date,evidence_ref:'SAMPLE fixture evidence',exact_category_label:'SAMPLE official hazard',...source}});
    await prisma.railwayStation.create({data:{station_code:stationCode,name:'SAMPLE reviewed station',country_code:'IN',network:'SAMPLE_NETWORK',active:true,valid_until:'2099-01-01',...source}});
    await prisma.issueCategory.create({data:{category_id:categoryId,code:issueType,name_en:'SAMPLE observed hazard',name_kn:'ಮಾದರಿ',description_en:'SAMPLE',description_kn:'ಮಾದರಿ',icon:'test',regional_availability:[],verification_status:'SAMPLE',source:source.source,verification_date:source.verification_date,verified_by:'SAMPLE fixture',
      routing_questions:[{id:'premises',text:{en:'Where is the issue?',kn:'ಎಲ್ಲಿದೆ?'},options:[{value:'railway_station',en:'Inside station',kn:'ನಿಲ್ದಾಣದ ಒಳಗೆ',requires_manual_check:true,requires_station_confirmation:true},{value:'unsure',en:'Unsure',kn:'ಖಚಿತವಿಲ್ಲ',requires_manual_check:true}]}]}});
    await prisma.intakeRule.create({data:{...reviewedEvidence(),rule_id:ruleId,authority_id:authorityId,channel_id:channelId,issue_type:issueType,criteria:{country_code:'IN',network:'SAMPLE_NETWORK',required_answers:answers},active:true,valid_until:'2099-01-01',...source}});
    const registration=await request(app).post('/api/auth/register').send({email:`station-${suffix}@example.com`,password:'CivicFlowPass123!',name:'Sample Citizen',consentGiven:true});
    userId=registration.body.data.user.id;cookie=registration.headers['set-cookie'].find((item:string)=>item.startsWith('token=')).split(';')[0];
  });
  beforeEach(()=>{vi.restoreAllMocks();vi.spyOn(storageProvider,'getFileBuffer').mockResolvedValue(photo);});
  afterAll(async()=>{vi.restoreAllMocks();if(userId)await prisma.user.delete({where:{id:userId}});await prisma.authority.delete({where:{authority_id:authorityId}});await prisma.issueCategory.delete({where:{category_id:categoryId}});await prisma.railwayStation.delete({where:{station_code:stationCode}});});
  const payload=()=>({categoryId,description:'SAMPLE observed station floor hazard',locationLat:25.6,locationLng:85.1,routingAnswers:answers,stationCode,stationName:'SAMPLE reviewed station',stationConfirmed:true});
  const save=async()=>{
    const response=await request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').send(payload());
    expect(response.status).toBe(201);const complaint=response.body.data.complaint;
    await prisma.evidence.create({data:{complaint_id:complaint.id,file_path:'SAMPLE-photo',file_size:photo.length,mime_type:'image/jpeg',server_sha256:crypto.createHash('sha256').update(photo).digest('hex')}});
    return complaint;
  };
  it('searches reviewed stations and requires the explicit confirmation flag',async()=>{
    const search=await request(app).get('/api/authorities/stations').query({q:stationCode});expect(search.body.data.stations).toEqual([expect.objectContaining({station_code:stationCode})]);
    const response=await request(app).get('/api/authorities/resolve').query({lat:25.6,lng:85.1,issueType,answers:JSON.stringify(answers),stationCode,stationConfirmed:'false'});
    expect(response.status).toBe(400);
  });
  it('prepares a national intake package without fabricated municipal or maintenance responsibility',async()=>{
    const complaint=await save();expect(complaint.civicflow_id).toMatch(/^CF-IN-/);
    const response=await request(app).post(`/api/complaints/${complaint.id}/prepare`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest');
    expect(response.status).toBe(200);expect(response.body.data.handoffPackage.resolutionType).toBe('OFFICIAL_INTAKE_CHANNEL');
    expect(response.body.data.handoffPackage.preparedTextToCopy).toContain('Maintenance owner: not confirmed');
    const saved=await prisma.complaint.findUniqueOrThrow({where:{id:complaint.id}});
    expect(saved.status).toBe('READY_TO_FILE');expect(saved.routing_confidence).toBe('MANUAL_CHECK');expect(saved.ward_id).toBeNull();expect(saved.local_body_id).toBeNull();
    expect((saved.routing_evidence as any).resolution_type).toBe('OFFICIAL_INTAKE_CHANNEL');
    expect(saved.official_reference).toBeNull();
  });
  it('rejects an unconfirmed station at save time and preserves a draft if the reviewed scope expires',async()=>{
    const bad=await request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').send({...payload(),stationConfirmed:false});expect(bad.status).toBe(400);
    const complaint=await save();await prisma.intakeRule.update({where:{rule_id:ruleId},data:{valid_until:'2000-01-01'}});
    try{
      const response=await request(app).post(`/api/complaints/${complaint.id}/prepare`).set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest');expect(response.status).toBe(409);
      expect((await prisma.complaint.findUniqueOrThrow({where:{id:complaint.id}})).status).toBe('DRAFT');
    }finally{await prisma.intakeRule.update({where:{rule_id:ruleId},data:{valid_until:'2099-01-01'}});}
  });
});
