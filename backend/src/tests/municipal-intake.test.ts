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

it('gives any other web portal one copy field per common form field, and phone channels none',()=>{
 const c={civicflow_id:'CF-SAMPLE',category:{name_en:'Waste'},description:'Rubbish beside the bus stop',location_address:'Sample road',landmark:'Bus stop',location_lat:12.9,location_lng:77.6,evidence:[]};
 const base={...catalog.channels[0],authority:catalog.authorities[0]};
 const web={...base,authority:{...base.authority,type:'MUNICIPAL_CORPORATION'}};
 const p=buildAssistedPackage(c,web,{},'en',false);
 expect(p.canOpen).toBe(true);
 expect(p.filingFields.map(f=>f.label)).toEqual(['Subject','Description','Address','Landmark']);
 expect(p.filingFields[0].value).toBe('Waste – Bus stop');
 expect(p.filingFields[1].value).toBe(p.preparedTextToCopy);
 expect(buildAssistedPackage({...c,landmark:null,location_address:'null, null'},web,{},'en',false).filingFields.map(f=>f.label)).toEqual(['Subject','Description']);
 expect(buildAssistedPackage(c,{...web,method:'phone',endpoint_ref:'tel:1533',helpline_displayed:'1533'},{},'en',false).filingFields).toEqual([]);
});

it('gives a national portal the full complaint text with its location, and never names an owner',()=>{
 const c={civicflow_id:'CF-IN-SAMPLE',category:{name_en:'Waste'},description:'Rubbish beside the bus stop',location_address:'Sample road, Pune',location_lat:18.52,location_lng:73.85,evidence:[]};
 const national={...catalog.channels[0],directory_region:'India',authority:catalog.authorities[0]};
 const p=buildAssistedPackage(c,national,{resolution_type:'NEEDS_MANUAL_CHECK'},'en',true);
 expect(p.filingFields.map(f=>f.label)).toEqual(['Subject','Description','Address']);
 expect(p.filingFields[1].value).toContain('Sample road, Pune');
 expect(p.filingFields[1].value).toContain('18.52, 73.85');
 expect(p.filingFields[1].value).toContain('responsibility and intake scope are not confirmed by CivicFlow');
 expect(p.authorityName).toBe('');expect(p.resolutionType).toBe('NEEDS_MANUAL_CHECK');
});

describe('WhatsApp one-tap channels anywhere in India',()=>{
  const sample=()=>{const base=JSON.parse(JSON.stringify(catalog));const a=base.authorities[0];const date=a.verification_date,who=a.verified_by;
    a.authority_id='auth-sample-wa';a.name='SAMPLE City Corporation';a.official_website='https://sample.gov.in/contact';a.source=a.official_website;
    base.channels=[{...base.channels[0],channel_id:'chan-sample-wa',authority_id:'auth-sample-wa',method:'whatsapp',endpoint_ref:'https://wa.me/919800000000',helpline_displayed:'+91 98000 00000',official_url_checked:a.official_website,directory_region:'Sample City',reviewer:who,date_checked:date,evidence_ref:'sample-wa.png',exact_category_label:null,coverage_statement:null,ownership_statement:null}];
    base.authorities=[a];return base;};
  it('loads a verified WhatsApp number for any region',()=>expect(validateRailwayCatalog(sample(),true,'CIVIC_INTAKE_DIRECTORY').channels[0].directory_region).toBe('Sample City'));
  it('rejects a number that differs from the one on the checked official page',()=>{const c=sample();c.channels[0].helpline_displayed='+91 98000 00001';expect(()=>validateRailwayCatalog(c,true,'CIVIC_INTAKE_DIRECTORY')).toThrow();});
});
