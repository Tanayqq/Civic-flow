import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

// Isolated SAMPLE category: never modifies production seed records or certifies ownership.
describe('persisted citizen clarification API', () => {
  let cookie:string; let userId:string; const suffix=Date.now().toString(); const categoryId=`SAMPLE-routing-${suffix}`;
  const questions=[{id:'premises',text:{en:'Where is it?',kn:'ಎಲ್ಲಿದೆ?'},options:[
    {value:'public_road',en:'Public road',kn:'ಸಾರ್ವಜನಿಕ ರಸ್ತೆ',requires_manual_check:false},
    {value:'unsure',en:'Not sure',kn:'ಖಚಿತವಿಲ್ಲ',requires_manual_check:true},
  ]}];
  beforeAll(async()=>{
    await prisma.issueCategory.create({data:{category_id:categoryId,code:`SAMPLE_${suffix}`,name_en:'SAMPLE routing',name_kn:'ಮಾದರಿ',description_en:'SAMPLE test only',description_kn:'ಮಾದರಿ',icon:'test',regional_availability:[],verification_status:'SAMPLE',source:'https://example.invalid/SAMPLE',verification_date:'2026-10-19',verified_by:'SAMPLE fixture',routing_questions:questions}});
    const registration=await request(app).post('/api/auth/register').send({email:`routing-${suffix}@example.com`,password:'CivicFlowPass123!',name:'Sample Citizen',consentGiven:true});
    userId=registration.body.data.user.id;
    cookie=registration.headers['set-cookie'].find((entry:string)=>entry.startsWith('token=')).split(';')[0];
  });
  afterAll(async()=>{if(userId)await prisma.user.delete({where:{id:userId}});await prisma.issueCategory.delete({where:{category_id:categoryId}});});
  const payload=()=>({categoryId,description:'SAMPLE observed road defect',locationLat:13.02,locationLng:77.55,routingConfidence:'HIGH',wardSource:'official_polygon',routingAnswers:[{questionId:'premises',value:'public_road'}]});
  it('stores server-derived bilingual answer snapshots and ignores client confidence/ward claims',async()=>{
    const response=await request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').send(payload());
    expect(response.status).toBe(201);
    const saved=await prisma.complaint.findUniqueOrThrow({where:{id:response.body.data.complaint.id}});
    expect(saved.routing_confidence).toBe('MANUAL_CHECK');expect(saved.ward_source).toBe('unknown');expect(saved.ward_id).toBeNull();
    expect(saved.routing_answers).toEqual([{questionId:'premises',value:'public_road',question:{en:'Where is it?',kn:'ಎಲ್ಲಿದೆ?'},answer:{en:'Public road',kn:'ಸಾರ್ವಜನಿಕ ರಸ್ತೆ'},source:'citizen_reported'}]);
    const fetched=await request(app).get(`/api/complaints/${saved.id}`).set('Cookie',cookie);
    expect(fetched.body.data.complaint.routing_answers).toEqual(saved.routing_answers);
  });
  it('rejects invented options and forged evidence in citizen answers',async()=>{
    for(const routingAnswers of [[{questionId:'premises',value:'invented_owner'}],[{questionId:'premises',value:'public_road',source:'VERIFIED'}]]){
      const response=await request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').send({...payload(),routingAnswers});
      expect(response.status).toBe(400);
    }
  });
  it('returns typed questions from database data on the real resolve endpoint',async()=>{
    const response=await request(app).get('/api/authorities/resolve').query({lat:13.02,lng:77.55,issueType:`SAMPLE_${suffix}`});
    expect(response.body.data.resolution_type).toBe('NEEDS_MANUAL_CHECK');expect(response.body.data.questions).toHaveLength(1);
    expect(response.body.data.clarification_required).toBe(true);expect(response.body.data.authority).toBeNull();
  });
  it('does not replay a different answer under the same save key',async()=>{
    const save=(routingAnswers:any)=>request(app).post('/api/complaints').set('Cookie',cookie).set('X-Requested-With','XMLHttpRequest').set('Idempotency-Key',`SAMPLE-answer-key-${suffix}`).send({...payload(),routingAnswers});
    expect((await save([{questionId:'premises',value:'public_road'}])).status).toBe(201);
    expect((await save([{questionId:'premises',value:'public_road'}])).status).toBe(200);
    expect((await save([{questionId:'premises',value:'unsure'}])).status).toBe(409);
  });
});
