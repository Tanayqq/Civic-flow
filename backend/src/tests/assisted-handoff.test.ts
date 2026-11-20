import { reviewedEvidence } from './evidence-fixtures';
import crypto from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const m=vi.hoisted(()=>({find:vi.fn(),channels:vi.fn(),audit:vi.fn(),update:vi.fn(),create:vi.fn(),bytes:vi.fn(),resolve:vi.fn()}));
vi.mock('../infrastructure/db',()=>({prisma:{complaint:{findFirst:m.find},submissionChannel:{findMany:m.channels},auditLog:{findUnique:m.audit,findFirst:m.audit},$transaction:(fn:any)=>fn({complaint:{update:m.update},auditLog:{create:m.create}})}}));
vi.mock('../modules/authority/authority.controller',()=>({resolveRoutingData:m.resolve}));
vi.mock('../infrastructure/providers/storage.provider',()=>({storageProvider:{getFileBuffer:m.bytes},MAX_FILE_SIZE_BYTES:1000,verifyMagicBytes:(b:Buffer)=>b[0]===255}));
import { actionableChannel,buildAssistedPackage,getAssistedHandoff,recordHandoffOpened } from '../modules/complaint/assisted-handoff';
const channel=()=>({...reviewedEvidence('https://sample.invalid/file'),channel_id:'sample',active:true,verification_status:'VERIFIED',source:'https://sample.invalid/source',verified_by:'Sample Reviewer',verification_date:'2026-10-19',link_checked_at:'2026-10-19',evidence_ref:'SAMPLE evidence',exact_category_label:'SAMPLE official category',supported_issue_types:['sample'],method:'manual',endpoint_ref:'https://sample.invalid/file',authority:{authority_id:'sample',official_website:'https://sample.invalid/source',name:'SAMPLE intake',verification_status:'VERIFIED',source:'https://sample.invalid/source',verification_date:'2026-10-19',verified_by:'Sample Reviewer'}});
const bytes=Buffer.from([255,1,2]);
const complaint=()=>({id:'one',civicflow_id:'CF-SAMPLE',status:'DRAFT',category:{active:true,code:'sample',name_en:'SAMPLE category',name_kn:'ಮಾದರಿ',routing_questions:[]},description:'Broken flooring reported',routing_answers:[],location_lat:13,location_lng:77,evidence:[{id:'photo',file_path:'sample',file_size:3,mime_type:'image/jpeg',server_sha256:crypto.createHash('sha256').update(bytes).digest('hex'),is_live_captured:false,captured_at:new Date()}]});
const response=()=>{const r:any={status:vi.fn(),json:vi.fn()};r.status.mockReturnValue(r);return r;};
const request=(body:any={})=>({params:{id:'one'},query:{},body,user:{userId:'owner'},get:()=> 'unique-key'} as any);
beforeEach(()=>{vi.clearAllMocks();m.find.mockResolvedValue(complaint());m.channels.mockResolvedValue([channel()]);m.resolve.mockResolvedValue({status:200,body:{data:{resolved:false,resolution_type:'NEEDS_MANUAL_CHECK'}}});m.audit.mockResolvedValue(null);m.bytes.mockResolvedValue(bytes);m.update.mockResolvedValue({status:'READY_TO_FILE'});});
describe('assisted handoff verified channels and honest delivery',()=>{
  it('requires current metadata, one exact category, safe bare endpoint and human provenance',()=>{
    expect(actionableChannel(channel())).toBe(true);
    for(const patch of [{identity_status:'UNVERIFIED'},{page_loaded_ok:false},{official_url_checked:'https://other.invalid/file'},{date_checked:'2026-02-30'},{date_checked:'2999-01-01'},{evidence_ref:''},{reviewer:'Codex'},{endpoint_ref:'javascript:alert(1)'},{endpoint_ref:'https://sample.invalid/file?body=secret'},{endpoint_ref:'https://user:secret@sample.invalid/file'}])expect(actionableChannel({...channel(),...patch})).toBe(false);
    expect(actionableChannel({...channel(),method:'email',endpoint_ref:'mailto:sample@example.invalid'})).toBe(true);
    expect(actionableChannel({...channel(),method:'email',endpoint_ref:'mailto:sample@example.invalid?body=autofill'})).toBe(false);
  });
  it('accepts a WhatsApp number only when it matches the number shown on the checked official page',()=>{
    const wa=(patch:any={})=>({...channel(),method:'whatsapp',endpoint_ref:'https://wa.me/919800000000',helpline_displayed:'+91 98000 00000',...patch});
    expect(actionableChannel(wa())).toBe(true);
    for(const patch of [{helpline_displayed:'+91 98000 00001'},{helpline_displayed:null},{endpoint_ref:'https://wa.me/919800000000?text=prefilled'},{endpoint_ref:'https://evil.invalid/919800000000'},{endpoint_ref:'https://wa.me/12'},{identity_status:'UNVERIFIED'},{active:false}])
      expect(actionableChannel(wa(patch)),JSON.stringify(patch)).toBe(false);
  });
  it('does not elevate legacy verification or URL identity into scope or ownership',()=>{
    expect(actionableChannel({...channel(),identity_status:'UNVERIFIED'})).toBe(false);
    const identityOnly={...channel(),intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED'};
    const scope=buildAssistedPackage(complaint(),identityOnly,{resolution_type:'OFFICIAL_INTAKE_CHANNEL'},'en',true);
    expect(scope.identityStatus).toBe('VERIFIED');expect(scope.canOpen).toBe(true);expect(scope.resolutionType).toBe('NEEDS_MANUAL_CHECK');expect(scope.fullText).toContain('CivicFlow classification:');expect(scope.fullText).not.toContain('Official category:');expect(scope.authorityName).toBe('');
    const intake={...identityOnly,intake_scope_status:'VERIFIED'};
    expect(buildAssistedPackage(complaint(),intake,{resolution_type:'OFFICIAL_INTAKE_CHANNEL'},'en').resolutionType).toBe('OFFICIAL_INTAKE_CHANNEL');
    expect(buildAssistedPackage(complaint(),intake,{resolution_type:'CONFIRMED_AUTHORITY'},'en').resolutionType).toBe('NEEDS_MANUAL_CHECK');
    expect(actionableChannel({...channel(),method:'phone',endpoint_ref:'tel:12345',helpline_displayed:'12345'})).toBe(true);
    expect(actionableChannel({...channel(),method:'phone',endpoint_ref:'tel:12345',helpline_displayed:'54321'})).toBe(false);
  });
  it('builds bilingual citizen facts without invented capture time or maintenance owner',()=>{
    const p=buildAssistedPackage(complaint(),channel(),{},'en',true);
    expect(p.resolutionType).toBe('NEEDS_MANUAL_CHECK');expect(p.authorityName).toBe('');expect(p.fullText).toContain('not confirmed by CivicFlow');expect(p.fullText).toContain('original capture time is not verified');expect(p.fullText).not.toContain('In-app capture time');expect(p.fullText).not.toMatch(/\b(I|my|we|our)\b/i);expect(p.photo?.evidenceId).toBe('photo');
    expect(buildAssistedPackage(complaint(),channel(),{},'kn',true).fullText).toContain('ನಾಗರಿಕರು');
  });
  it('writes an actionable request with paragraph breaks and preserves the reference and citizen description',()=>{
    const p=buildAssistedPackage(complaint(),null,{},'en');
    expect(p.fullText).toMatch(/^Subject: Request to inspect/);
    expect(p.fullText).toContain('\n\nDescription provided by citizen: Broken flooring reported');
    expect(p.fullText).toContain('Please inspect the reported location');
    expect(p.fullText).toContain('CivicFlow reference: CF-SAMPLE');
    expect(p.fullText).not.toContain('platform 3');
  });
  it('allows a reviewed official system without prescribing a category, but rejects invented official labels',()=>{
    const intake={...channel(),method:'official_intake',exact_category_label:null};
    expect(actionableChannel(intake)).toBe(true);
    const identityOnly={...intake,intake_scope_status:'NOT_ESTABLISHED',ownership_status:'NOT_ESTABLISHED'};expect(buildAssistedPackage(complaint(),identityOnly,{resolution_type:'OFFICIAL_INTAKE_CHANNEL'},'en').resolutionType).toBe('NEEDS_MANUAL_CHECK');
    const p=buildAssistedPackage(complaint(),intake,{resolution_type:'OFFICIAL_INTAKE_CHANNEL'},'en');
    expect(p.fullText).toContain('CivicFlow classification: SAMPLE category');
    expect(p.fullText).not.toContain('Official category:');expect(p.canOpen).toBe(true);
  });
  it('preserves original facts while adapting a copy variant to published form restrictions',()=>{
    const p=buildAssistedPackage(complaint(),{...channel(),method:'official_intake',exact_category_label:null},{description_disallowed_characters:'{}!@#$^:;&+=₹÷,*%"',omit_map_url_from_description:true},'en');
    expect(p.fullText).toContain('https://www.google.com/maps/');
    expect(p.formText).not.toMatch(/[{}!@#$^:;&+=₹÷,*%"]|https:/);
    expect(p.formText).toContain('13  77');expect(p.formText).toContain(complaint().description);expect(p.formText).toContain('CF-SAMPLE');
  });
  it('does not silently truncate facts when an official limit is too small',()=>{const p=buildAssistedPackage(complaint(),{...channel(),max_chars:10},{},'en',true);expect(p.shortText).toBeNull();expect(p.shortTextFitsLimit).toBe(false);expect(p.fullText).toContain(complaint().description);});
  it('does not claim a photo is available when no finalized evidence exists',()=>{
    const missing=buildAssistedPackage({...complaint(),evidence:[]},null,{},'en');expect(missing.fullText).toContain('No finalized photo available');expect(missing.fullText).not.toContain('Photo available;');expect(missing.photo).toBeNull();
    const pending=buildAssistedPackage({...complaint(),evidence_finalized:false},channel(),{},'en',true);expect(pending.fullText).toContain('No finalized photo available');expect(pending.photo).toBeNull();
  });
  it('offers an explicitly abbreviated version within the verified limit without removing location facts',()=>{
    const p=buildAssistedPackage({...complaint(),description:'Damaged flooring. '.repeat(100)},{...channel(),max_chars:1100},{},'en',true);
    expect(p.shortText).not.toBeNull();expect([...p.shortText!].length).toBeLessThanOrEqual(1100);expect(p.shortText).toContain('abbreviated');expect(p.shortText).toContain('Coordinates: 13, 77');expect(p.shortText).toContain('https://www.google.com/maps/');expect(p.fullText.length).toBeGreaterThan(p.shortText!.length);
  });
  it('GET is read-only, filters unverified and mismatched category candidates and checks ownership',async()=>{
    m.channels.mockResolvedValue([channel(),{...channel(),channel_id:'unsafe',identity_status:'UNVERIFIED'},{...channel(),supported_issue_types:['other']}]);
    const r=response();await getAssistedHandoff(request(),r,vi.fn());expect(r.json.mock.calls[0][0].data.channels).toHaveLength(1);expect(m.update).not.toHaveBeenCalled();expect(m.find.mock.calls[0][0].where).toEqual({id:'one',user_id:'owner'});
    m.find.mockResolvedValue(null);const missing=response();await getAssistedHandoff(request(),missing,vi.fn());expect(missing.status).toHaveBeenCalledWith(404);
  });
  it('explicit choice prepares only READY with unverified ownership and audit has no complaint text',async()=>{const r=response();await recordHandoffOpened(request({channelId:'sample',lang:'en',consent:true,reminderOptIn:true}),r,vi.fn());const data=m.update.mock.calls[0][0].data;expect(data.status).toBe('READY_TO_FILE');expect(data.routing_evidence.resolution_type).toBe('NEEDS_MANUAL_CHECK');expect(data.routing_evidence.citizen_choice.scope_confirmed).toBe(false);expect(data.routing_confidence).toBe('MANUAL_CHECK');expect(data.followup_reminder_opt_in).toBe(true);expect(m.create.mock.calls[0][0].data.metadata).toEqual({channel_id:'sample',citizen_choice:true,request_hash:expect.any(String)});});
  it('requires consent and key, refuses unverified channel and unfinished photos',async()=>{
    const next=vi.fn();await recordHandoffOpened(request({channelId:'sample',consent:false}),response(),next);expect(next).toHaveBeenCalled();
    const req=request({channelId:'sample',consent:true});req.get=()=>undefined;await recordHandoffOpened(req,response(),next);expect(next).toHaveBeenCalledTimes(2);
    m.bytes.mockResolvedValue(Buffer.from('wrong'));const r=response();await recordHandoffOpened(request({channelId:'sample',consent:true}),r,vi.fn());expect(r.status).toHaveBeenCalledWith(409);expect(m.update).not.toHaveBeenCalled();
  });
  it('idempotent replay does not duplicate histories or audit events; conflicts do not change channel',async()=>{m.audit.mockResolvedValue({metadata:{channel_id:'sample',request_hash:crypto.createHash('sha256').update(JSON.stringify(['sample','en',null])).digest('hex')}});await recordHandoffOpened(request({channelId:'sample',consent:true}),response(),vi.fn());expect(m.update).not.toHaveBeenCalled();m.audit.mockResolvedValue({metadata:{channel_id:'other'}});const r=response();await recordHandoffOpened(request({channelId:'sample',consent:true}),r,vi.fn());expect(r.status).toHaveBeenCalledWith(409);});
});

it('includes the citizen-written landmark deterministically and labels later additions',()=>{const p=buildAssistedPackage({...complaint(),landmark:'Near bus stop',landmark_added_later:true},null,{},'en');expect(p.fullText).toContain('Landmark (citizen-written) — added later: Near bus stop');expect(p.fullText).toContain('Broken flooring reported');});
