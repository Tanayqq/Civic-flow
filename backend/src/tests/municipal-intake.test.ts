import fs from 'fs';
import path from 'path';
import {describe,it,expect} from 'vitest';
import {validateRailwayCatalog} from '../scripts/load-railway-intake';
import {buildAssistedPackage} from '../modules/complaint/assisted-handoff';
const catalog=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../authority-data/municipal-intake-catalog.json'),'utf8'));

describe('Bengaluru citizen-choice directory',()=>{
 it('validates the human-reviewed identity without adding owners, geometry or scope rules',()=>{
  const data=validateRailwayCatalog(catalog,true,'CIVIC_INTAKE_DIRECTORY');
  expect(data.authorities).toHaveLength(1);expect(data.channels).toHaveLength(1);
  expect(data.authorities[0].verification_status).toBe('UNVERIFIED');
  expect(data.stations).toEqual([]);expect(data.rules).toEqual([]);
  expect(data.channels[0]).toMatchObject({supported_issue_types:['garbage_dumping'],directory_region:'Bengaluru',identity_status:'VERIFIED',intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED',exact_category_label:null});
 });
 it.each(['en','kn'] as const)('renders a neutral manual-choice package and honest filing instructions (%s)',lang=>{
  const p=buildAssistedPackage({civicflow_id:'CF-SAMPLE',category:{name_en:'SAMPLE waste',name_kn:'ಮಾದರಿ'},description:'SAMPLE',evidence:[]},{...catalog.channels[0],authority:catalog.authorities[0]},{resolution_type:'NEEDS_MANUAL_CHECK'},lang,true);
  expect(p.channelUrl).toBe('https://nammabengaluru.org.in/login');
  expect(p.channelName).toContain('Bengaluru');expect(p.authorityName).toBe('');
  expect(p.resolutionType).toBe('NEEDS_MANUAL_CHECK');expect(p.citizenChoice).toBe(true);
  expect(p.instructions.join(' ')).toContain(lang==='en'?'CivicFlow has not verified an exact garbage category':'CivicFlow ನಿಖರ ಕಸದ ವರ್ಗ');
  expect(p.instructions.join(' ')).toContain(lang==='en'?'Opening this link does not submit':'ಈ ಲಿಂಕ್ ತೆರೆಯುವುದು ದೂರನ್ನು ಸಲ್ಲಿಸುವುದಿಲ್ಲ');
 });
 it.each(['inactive','missing reviewer','missing evidence','SAMPLE','scope claim','wrong URL','scope rule','missing region'])('refuses invalid production directory: %s',kind=>{
  const data=structuredClone(catalog), c=data.channels[0];
  if(kind==='inactive')c.active=false;
  if(kind==='missing reviewer')c.reviewer=null;
  if(kind==='missing evidence')c.evidence_ref=null;
  if(kind==='SAMPLE')c.verification_status='SAMPLE';
  if(kind==='scope claim'){c.intake_scope_status='VERIFIED';c.coverage_statement='SAMPLE claim';}
  if(kind==='wrong URL')c.endpoint_ref='https://sample.example.invalid';
  if(kind==='scope rule')data.rules.push({});
  if(kind==='missing region')c.directory_region=null;
  expect(()=>validateRailwayCatalog(data,true,'CIVIC_INTAKE_DIRECTORY')).toThrow();
 });
 it('cannot use the railway directory exception for civic records',()=>expect(()=>validateRailwayCatalog(catalog,true)).toThrow());
});

it('prepares separate official form fields without inventing owner, identity or address',()=>{
 const c={civicflow_id:'CF-SAMPLE',category:{name_en:'Waste'},description:'Rubbish beside the bus stop',location_address:'Sample road',location_lat:12.9,location_lng:77.6,evidence:[]};
 const channel={...catalog.channels[0],authority:catalog.authorities[0]};
 const p=buildAssistedPackage(c,channel,{},'en',true);
 expect(p.filingFields.map(f=>f.value)).toEqual([c.description,'Sample road','12.9','77.6']);
 expect(p.filingGuidance).toContain('Sub category: Garbage dump');
 expect(buildAssistedPackage(c,channel,{},'en',false).filingFields).toEqual([]);
 expect(p.ownershipStatus).toBe('NOT_ESTABLISHED');
 expect(buildAssistedPackage({...c,location_address:'null, null'},channel,{},'en',true).filingFields).toHaveLength(3);
 expect(buildAssistedPackage(c,{...channel,active:false},{}).filingFields).toEqual([]);
 expect(buildAssistedPackage(c,null,{}).filingFields).toEqual([]);
});
