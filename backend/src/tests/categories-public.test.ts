import {describe,it,expect,vi} from 'vitest';
import express from 'express';
import request from 'supertest';
const {findMany}=vi.hoisted(()=>({findMany:vi.fn()}));
vi.mock('../infrastructure/db',()=>({prisma:{issueCategory:{findMany}}}));
import {issueRouter} from '../modules/issue/issue.routes';

describe('public category API',()=>{
 it('selects only public vocabulary fields and never exposes internal review notes',async()=>{
  const row={category_id:'sample-category',code:'sample_issue',name_en:'Sample issue',name_kn:'ಮಾದರಿ',description_en:'Sample description',description_kn:'ಮಾದರಿ ವಿವರಣೆ',icon:'circle',active:true,source:'TODO: private source',verified_by:'TODO: human verifier',verification_status:'UNVERIFIED',verification_date:'2026-10-01'};
  // Emulate Prisma projection; removing select would expose the private fixture and fail.
  findMany.mockImplementation(async(args:any)=>[args.select?Object.fromEntries(Object.entries(args.select).filter(([,enabled])=>enabled).map(([key])=>[key,(row as any)[key]])):row]);
  const app=express();app.use('/api',issueRouter);
  const response=await request(app).get('/api/categories');
  expect(response.status).toBe(200);
  const fields=['category_id','code','name_en','name_kn','description_en','description_kn','icon','active'];
  expect(Object.keys(response.body.data.categories[0]).sort()).toEqual(fields.sort());
  for(const field of ['source','verified_by','verification_status','verification_date'])expect(response.body.data.categories[0]).not.toHaveProperty(field);
  expect(JSON.stringify(response.body)).not.toContain('TODO');
  expect(findMany).toHaveBeenCalledWith({where:{active:true},select:Object.fromEntries(fields.map(key=>[key,true])),orderBy:{name_en:'asc'}});
 });
});
