import { reviewedEvidence } from './evidence-fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const db=vi.hoisted(()=>({station:vi.fn(),rules:vi.fn()}));
vi.mock('../infrastructure/db',()=>({prisma:{railwayStation:{findUnique:db.station},intakeRule:{findMany:db.rules}}}));
vi.mock('../ai',()=>{throw new Error('Station intake must never load AI');});
import { checkedAnswers } from '../modules/authority/routing-contract';
import { resolveStationIntake } from '../modules/authority/station-intake';
import { validateRailwayCatalog } from '../scripts/load-railway-intake';
import fs from 'fs';import path from 'path';

// Entirely SAMPLE fixtures; not factual stations, categories, rules or government approvals.
const provenance={verification_status:'VERIFIED',source:'https://official.example.invalid/SAMPLE',verification_date:'2026-10-19',verified_by:'Sample Reviewer'};
const station=()=>({...provenance,station_code:'SAMPLE',name:'SAMPLE station',country_code:'IN',network:'SAMPLE_RAILWAY',active:true,valid_until:'2099-01-01'});
const questions=[{id:'premises',text:{en:'Where?',kn:'ಎಲ್ಲಿ?'},options:[
  {value:'railway_station',en:'Railway',kn:'ರೈಲ್ವೆ',requires_manual_check:true,requires_station_confirmation:true},
  {value:'public_road',en:'Public road',kn:'ರಸ್ತೆ',requires_manual_check:false},
  {value:'unsure',en:'Unsure',kn:'ಖಚಿತವಿಲ್ಲ',requires_manual_check:true},
]}];
const answers=(value='railway_station')=>checkedAnswers(questions,[{questionId:'premises',value}]);
const rule=()=>({...provenance,...reviewedEvidence(),rule_id:'SAMPLE-rule',authority_id:'SAMPLE-intake',channel_id:'SAMPLE-channel',issue_type:'SAMPLE_issue',active:true,valid_until:'2099-01-01',
  criteria:{country_code:'IN',network:'SAMPLE_RAILWAY',required_answers:[{questionId:'premises',value:'railway_station'}]},
  authority:{...provenance,authority_id:'SAMPLE-intake',name:'SAMPLE intake organisation'},
  channel:{...provenance,...reviewedEvidence('https://official.example.invalid/SAMPLE-form'),channel_id:'SAMPLE-channel',authority_id:'SAMPLE-intake',method:'manual',active:true,supported_issue_types:['SAMPLE_issue'],endpoint_ref:'https://official.example.invalid/SAMPLE-form'},
});
const selection={stationCode:'SAMPLE',confirmed:true as const};
describe('station intake policy',()=>{
  beforeEach(()=>{vi.clearAllMocks();db.station.mockResolvedValue(station());db.rules.mockResolvedValue([rule()]);});
  it('requires explicit station confirmation before checking intake scope',async()=>{
    const result=await resolveStationIntake('SAMPLE_issue',answers());
    expect(result?.body.data).toMatchObject({resolution_type:'NEEDS_MANUAL_CHECK',reason_code:'STATION_CONFIRMATION_REQUIRED'});expect(db.station).not.toHaveBeenCalled();
  });
  it('does not trust an internal caller passing a false confirmation flag',async()=>{
    const result=await resolveStationIntake('SAMPLE_issue',answers(),{stationCode:'SAMPLE',confirmed:false} as any);
    expect(result?.body.data.reason_code).toBe('STATION_CONFIRMATION_REQUIRED');expect(db.station).not.toHaveBeenCalled();
  });
  it('returns official intake with no claimed maintenance owner and no polygon lookup or AI',async()=>{
    const result=await resolveStationIntake('SAMPLE_issue',answers(),selection);
    expect(result?.body.data).toMatchObject({resolution_type:'OFFICIAL_INTAKE_CHANNEL',resolved:true,routing_confidence:'MANUAL_CHECK',authority:null,department:null,intake_organisation:{id:'SAMPLE-intake'}});
    expect(result?.body.data.evidence).toEqual(expect.arrayContaining([expect.objectContaining({record_type:'station',record_id:'SAMPLE'})]));
  });
  it.each(['unknown','unverified','expired','inactive','no-expiry'])('rejects %s station records',async kind=>{
    const record:any=station();if(kind==='unknown')db.station.mockResolvedValue(null);
    else{if(kind==='unverified')record.verification_status='UNVERIFIED';if(kind==='expired')record.valid_until='2000-01-01';if(kind==='inactive')record.active=false;if(kind==='no-expiry')record.valid_until=null;db.station.mockResolvedValue(record);}
    expect((await resolveStationIntake('SAMPLE_issue',answers(),selection))?.body.data.resolution_type).toBe('NEEDS_MANUAL_CHECK');expect(db.rules).not.toHaveBeenCalled();
  });
  it.each(['expired','wrong-network','wrong-country','wrong-channel-owner','unsupported-category','unsafe-url','missing-source','multiple','invalid-criteria'])('rejects %s intake scope',async kind=>{
    const value:any=rule();if(kind==='expired')value.valid_until='2000-01-01';if(kind==='wrong-network')value.criteria.network='OTHER';if(kind==='wrong-country')value.criteria.country_code='XX';
    if(kind==='wrong-channel-owner')value.channel.authority_id='OTHER';if(kind==='unsupported-category')value.channel.supported_issue_types=[];if(kind==='unsafe-url')value.channel.endpoint_ref='javascript:bad';if(kind==='missing-source')value.source='';if(kind==='invalid-criteria')value.criteria={};
    db.rules.mockResolvedValue(kind==='multiple'?[value,value]:[value]);
    expect((await resolveStationIntake('SAMPLE_issue',answers(),selection))?.body.data.resolution_type).toBe('NEEDS_MANUAL_CHECK');
  });
  it('does not use station intake to override an outside/unsure premises answer',async()=>{
    for(const value of ['public_road','unsure'])expect(await resolveStationIntake('SAMPLE_issue',answers(value),selection)).toBeNull();
    expect(db.station).not.toHaveBeenCalled();
  });
  it('reviews only the public intake identity without adding station or ownership records',()=>{
    const catalog=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../../authority-data/railway-intake-catalog.json'),'utf8'));
    expect(validateRailwayCatalog(catalog,false).stations).toHaveLength(0);
    expect(catalog.channels).toHaveLength(1);expect(catalog.rules).toHaveLength(0);
    expect(catalog.channels[0]).toMatchObject({active:true,identity_status:'VERIFIED',intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED',reviewer:'Tanay Kumar',date_checked:'2026-10-21',exact_category_label:null});
    expect(catalog.channels[0].supported_issue_types).toHaveLength(5);
    expect(validateRailwayCatalog(catalog,true).authorities[0].verification_status).toBe('UNVERIFIED');
    expect(catalog.channels.every((c:any)=>c.method==='official_intake' && c.exact_category_label===null)).toBe(true);
    expect(catalog.rules.every((r:any)=>r.criteria.required_answers.length===1)).toBe(true);
  });
});
