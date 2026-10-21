import fs from 'fs';
import path from 'path';
import {describe,it,expect} from 'vitest';
import {channelEvidenceErrors,channelEvidenceGates} from '../scripts/validate-seed-data';
import {validateRailwayCatalog} from '../scripts/load-railway-intake';
import {actionableChannel,buildAssistedPackage} from '../modules/complaint/assisted-handoff';
const catalog=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../authority-data/railway-intake-catalog.json'),'utf8'));
const channel=catalog.channels[0];
describe('confirmed RailMadad identity-only directory entry',()=>{
 it('passes channel validation without category or ownership evidence and contains no scope rules',()=>{
  expect(channelEvidenceErrors(channel,true)).toEqual([]);
  expect(channelEvidenceGates(channel,true)).toMatchObject({identity:true,intakeScope:false,ownership:false});
  expect(catalog.channels).toHaveLength(1);expect(catalog.rules).toEqual([]);
  expect(channel.exact_category_label).toBeNull();expect(channel.coverage_statement).toBeNull();expect(channel.ownership_statement).toBeNull();
 });
 it('offers an explicit neutral link without elevating the route',()=>{
  const c={civicflow_id:'CF-SAMPLE',category:{name_en:'SAMPLE issue',name_kn:'ಮಾದರಿ'},description:'SAMPLE',location_lat:13,location_lng:77,evidence:[]};
  const p=buildAssistedPackage(c,{...channel,authority:catalog.authorities[0]},{resolution_type:'NEEDS_MANUAL_CHECK'},'en',true);
  expect(actionableChannel(channel)).toBe(true);expect(p.canOpen).toBe(true);
  expect(p.resolutionType).toBe('NEEDS_MANUAL_CHECK');expect(p.authorityName).toBe('');
  expect(p.fullText).not.toMatch(/Responsible authority|assigns it|Official category/i);
  expect(p.identityStatus).toBe('VERIFIED');expect(p.intakeScopeStatus).toBe('NOT_ESTABLISHED');expect(p.ownershipStatus).toBe('NOT_ESTABLISHED');
 });
 it.each(['en','kn'] as const)('includes flooring guidance as a suggestion only (%s)',lang=>{
  const p=buildAssistedPackage({civicflow_id:'CF-SAMPLE',category:{name_en:'SAMPLE',name_kn:'ಮಾದರಿ'},description:'SAMPLE',evidence:[]},{...channel,authority:catalog.authorities[0]},{resolution_type:'NEEDS_MANUAL_CHECK'},lang,true);
  expect(p.instructions.join(' ')).toContain('Passenger Amenities');
  expect(p.instructions.join(' ')).toContain('Others');
  expect(p.instructions.join(' ')).toContain('Foot over/under Bridge');
  expect(p.instructions.join(' ')).toContain(lang==='en'?'suggested match, not a Railway-confirmed classification':'ಇದು ಸಲಹೆ ಮಾತ್ರ');
  expect(channel.exact_category_label).toBeNull();
  expect(p.intakeScopeStatus).toBe('NOT_ESTABLISHED');
 });
 it('hides inactive records',()=>expect(actionableChannel({...channel,active:false})).toBe(false));
 it.each(['reviewer','date_checked','evidence_ref'])('fails identity validation without %s',field=>{
  expect(channelEvidenceErrors({...channel,[field]:null},true).length).toBeGreaterThan(0);
  expect(actionableChannel({...channel,[field]:null})).toBe(false);
 });
});

describe('narrow directory-parent production import',()=>{
 it('permits the reviewed system link without promoting its parent to an owner',()=>{
  const d=validateRailwayCatalog(catalog,true);
  expect(d.authorities[0].verification_status).toBe('UNVERIFIED');expect(d.rules).toEqual([]);
 });
 it.each(['parent type','parent source','parent SAMPLE','parent reviewer','inactive channel','unreviewed channel','scope claim','owner claim','different URL'])('refuses the directory exception for %s',change=>{
  const d=structuredClone(catalog);const a=d.authorities[0];const c=d.channels[0];
  if(change==='parent type')a.type='MUNICIPAL';
  if(change==='parent source')a.source='https://different.example.invalid';
  if(change==='parent SAMPLE')a.verification_status='SAMPLE';
  if(change==='parent reviewer')a.verified_by='Different Reviewer';
  if(change==='inactive channel')c.active=false;
  if(change==='unreviewed channel')c.identity_status='UNVERIFIED';
  if(change==='scope claim'){c.intake_scope_status='VERIFIED';c.coverage_statement='SAMPLE scope';}
  if(change==='owner claim'){c.ownership_status='VERIFIED';c.ownership_statement='SAMPLE owner';}
  if(change==='different URL')c.endpoint_ref='https://different.example.invalid';
  expect(()=>validateRailwayCatalog(d,true)).toThrow();
 });
});
