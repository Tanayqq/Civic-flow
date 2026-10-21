import {describe,it,expect} from 'vitest';
import {channelEvidenceErrors,channelEvidenceGates,isPersonalName,checkRecordErrors} from '../scripts/validate-seed-data';
import {actionableChannel} from '../modules/complaint/assisted-handoff';
const sample=()=>({active:true,verification_status:'UNVERIFIED',identity_status:'VERIFIED',intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED',official_url_checked:'https://sample.example.invalid/intake',page_loaded_ok:true,date_checked:'2026-10-01',reviewer:'Sample Reviewer',evidence_ref:'SAMPLE screenshot filename.png',coverage_statement:null,ownership_statement:null,method:'manual',endpoint_ref:'https://sample.example.invalid/intake'});
describe('separate channel evidence gates — SAMPLE fixtures only',()=>{
 it('does not elevate legacy VERIFIED when new evidence statuses are missing',()=>expect(channelEvidenceGates({active:true,verification_status:'VERIFIED'}).identity).toBe(false));
 it('permits identity-only neutral access',()=>{expect(channelEvidenceGates(sample())).toMatchObject({identity:true,intakeScope:false,ownership:false});expect(actionableChannel(sample())).toBe(true);});
 it.each(['UNVERIFIED','NOT_ESTABLISHED','CONFLICTING'])('blocks identity %s even with legacy VERIFIED',identity_status=>expect(channelEvidenceGates({...sample(),verification_status:'VERIFIED',identity_status}).identity).toBe(false));
 it('independently requires scope and ownership statements',()=>{
 expect(channelEvidenceErrors({...sample(),intake_scope_status:'VERIFIED'})).toContain('Verified intake scope requires coverage_statement');
 expect(channelEvidenceGates({...sample(),intake_scope_status:'VERIFIED',coverage_statement:'SAMPLE scope'})).toMatchObject({identity:true,intakeScope:true,ownership:false});
 expect(channelEvidenceErrors({...sample(),ownership_status:'VERIFIED'})).toContain('Verified ownership requires ownership_statement');
 expect(channelEvidenceGates({...sample(),ownership_status:'VERIFIED',ownership_statement:'SAMPLE responsibility'})).toMatchObject({identity:true,intakeScope:false,ownership:true});
 });
 it.each(['CivicFlow Core Team','AI','Codex','Antigravity','',null])('rejects non-human reviewer %s',reviewer=>expect(channelEvidenceErrors({...sample(),reviewer}).length).toBeGreaterThan(0));
 it.each(['2026-02-30','2999-01-01','bad',''])('rejects invalid or future date %s',date_checked=>expect(channelEvidenceErrors({...sample(),date_checked}).length).toBeGreaterThan(0));
 it.each(['reviewer','date_checked','evidence_ref'])('NOT_ESTABLISHED requires %s',field=>expect(channelEvidenceErrors({...sample(),identity_status:'UNVERIFIED',[field]:null}).length).toBeGreaterThan(0));
 it('requires page load and safe matching URL',()=>{
 for(const patch of [{page_loaded_ok:false},{official_url_checked:'http://sample.invalid'},{official_url_checked:'https://user:pass@sample.invalid'}])expect(channelEvidenceGates({...sample(),...patch}).identity).toBe(false);
 expect(actionableChannel({...sample(),endpoint_ref:'https://different.example.invalid'})).toBe(false);
 });
 it('rejects inactive, unreviewed and SAMPLE production evidence',()=>{
 expect(channelEvidenceGates({...sample(),active:false}).identity).toBe(false);
 expect(channelEvidenceErrors({...sample(),active:false},true)).toContain('Production evidence records must be active');
 expect(channelEvidenceErrors({...sample(),ownership_status:'UNVERIFIED'},true)).toContain('Production refuses unreviewed evidence statuses');
 expect(channelEvidenceErrors({...sample(),verification_status:'SAMPLE'},true)).toContain('Production refuses SAMPLE records');
 });
 it('labels SAMPLE outside production and hides production actions',()=>{
 expect(channelEvidenceGates({...sample(),verification_status:'SAMPLE'},false)).toMatchObject({identity:true,demoData:true});
 expect(channelEvidenceGates({...sample(),verification_status:'SAMPLE'},true)).toMatchObject({identity:false,intakeScope:false,ownership:false,demoData:false});
 });
 it('requires matching reviewed helpline digits',()=>{
 expect(actionableChannel({...sample(),method:'phone',endpoint_ref:'tel:12345',helpline_displayed:'12345'})).toBe(true);
 expect(actionableChannel({...sample(),method:'phone',endpoint_ref:'tel:12345',helpline_displayed:'54321'})).toBe(false);
 });
 it('defaults to no gates and rejects NOT_PUBLISHED',()=>{
 expect(channelEvidenceErrors({})).toEqual([]);expect(channelEvidenceGates({})).toMatchObject({identity:false,intakeScope:false,ownership:false});
 expect(channelEvidenceErrors({identity_status:'NOT_PUBLISHED'})).toContain('Invalid identity_status');
 });
});
describe('personal reviewer names and independent evidence gates',()=>{
 it.each(['Nair','Naidu','Pillai','Jain','Sai','Kailash','Vaibhav','Chaitra','Contestant',"O'Brien",'Anne-Marie','K. Rao','ತನಯ್ ಕುಮಾರ್'])('accepts personal name %s',name=>expect(isPersonalName(name)).toBe(true));
 it.each(['AI','Some AI Reviewer','Codex Reviewer','Antigravity','System','Admin','Test Reviewer','Unknown','CivicFlow Core Team','todoReviewer','TODO Person','','...','123'])('rejects reserved/non-name %s',name=>expect(isPersonalName(name)).toBe(false));
 it.each(['UNVERIFIED','NOT_ESTABLISHED','CONFLICTING'])('requires verified identity before scope/ownership: %s',identity_status=>expect(channelEvidenceGates({...sample(),identity_status,intake_scope_status:'VERIFIED',ownership_status:'VERIFIED',coverage_statement:'SAMPLE scope',ownership_statement:'SAMPLE ownership'})).toMatchObject({identity:false,intakeScope:false,ownership:false}));
 it('does not grant conflicting scope',()=>expect(channelEvidenceGates({...sample(),intake_scope_status:'CONFLICTING'}).intakeScope).toBe(false));
 it('accepts fully reviewed active legacy UNVERIFIED evidence in production',()=>expect(channelEvidenceErrors(sample(),true)).toEqual([]));
});

// SAMPLE fixtures: legacy UNVERIFIED remains allowed only with completed evidence and real provenance text.
describe.each(['channel_id','rule_id'])('production provenance for %s',idField=>{
 const record=()=>({...sample(),[idField]:'sample-record',source:'https://sample.example.invalid/source',verified_by:'Sample Reviewer'});
 it('accepts complete non-placeholder provenance',()=>expect(checkRecordErrors('sample.json',record(),idField,true)).toEqual([]));
 it.each(['source','verified_by'])('rejects placeholder %s without changing development behavior',field=>{
  const row={...record(),[field]:'TODO: pending review'};
  expect(checkRecordErrors('sample.json',row,idField,true)).toContain('Production channel/rule requires non-placeholder source and verified_by');
  expect(checkRecordErrors('sample.json',row,idField,false)).toEqual([]);
 });
});
