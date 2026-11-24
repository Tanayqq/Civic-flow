import { reviewedEvidence } from './evidence-fixtures';
import { describe, expect, it, vi, beforeEach } from 'vitest';
const db = vi.hoisted(() => ({category:vi.fn(),count:vi.fn(),wardCount:vi.fn(),query:vi.fn(),rules:vi.fn()}));
vi.mock('../infrastructure/db', () => ({prisma:{issueCategory:{findUnique:db.category},authority:{count:db.count},ward:{count:db.wardCount},$queryRawUnsafe:db.query,routingRule:{findMany:db.rules}}}));
vi.mock('../ai', () => {throw new Error('Routing must not import the AI layer');});
import { checkedAnswers, buildRoutingContract, RoutingEvidence } from '../modules/authority/routing-contract';
import { resolveRoutingData } from '../modules/authority/authority.controller';
import { checkRecordErrors } from '../scripts/validate-seed-data';

// SAMPLE fixtures only. These do not certify real authorities, URLs or ownership.
const records = (types: RoutingEvidence['record_type'][]) => types.map(type => ({...reviewedEvidence(),record_type:type,record_id:`SAMPLE-${type}`,
  verification_status:'VERIFIED',source:'https://official.example.invalid/SAMPLE',verification_date:'2026-10-19',verified_by:'Sample Reviewer'}));
const questions = [{id:'premises',text:{en:'Where is it?',kn:'ಎಲ್ಲಿದೆ?'},options:[
  {value:'public_road',en:'Public road',kn:'ಸಾರ್ವಜನಿಕ ರಸ್ತೆ',requires_manual_check:false},
  {value:'railway_station',en:'Railway station',kn:'ರೈಲ್ವೆ ನಿಲ್ದಾಣ',requires_manual_check:true},
  {value:'unsure',en:'Not sure',kn:'ಖಚಿತವಿಲ್ಲ',requires_manual_check:true},
]}];

describe('typed, evidence-backed routing policy', () => {
  it.each([
    ['CONFIRMED_AUTHORITY',['coverage','rule','authority','department']],
    ['OFFICIAL_INTAKE_CHANNEL',['intake_scope','rule','authority','channel']],
    ['NEEDS_MANUAL_CHECK',[]],
  ] as const)('returns %s only with its required evidence', (type, required) => {
    const result = buildRoutingContract(type,records([...required]),checkedAnswers([],[]));
    expect(result.resolution_type).toBe(type);
    expect(result.explanation_i18n.en).toBeTruthy(); expect(result.explanation_i18n.kn).toBeTruthy();
    expect(result.explanation_i18n.en).not.toContain('Filed with');
  });
  it.each(['SAMPLE','UNVERIFIED'])('never promotes %s records to confirmed or official intake', status => {
    for (const type of ['CONFIRMED_AUTHORITY','OFFICIAL_INTAKE_CHANNEL'] as const) {
      const evidence=records(['coverage','rule','authority','department','intake_scope','channel']);evidence[0].verification_status=status;
      expect(buildRoutingContract(type,evidence,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
    }
  });
  it('legacy VERIFIED provenance alone cannot establish ownership or intake scope',()=>{
    const legacy=records(['coverage','rule','authority','department','intake_scope','channel']).map(({identity_status,intake_scope_status,ownership_status,...record})=>record);
    for(const requested of ['CONFIRMED_AUTHORITY','OFFICIAL_INTAKE_CHANNEL'] as const)expect(buildRoutingContract(requested,legacy,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
  });
  it('requires independently established scope and ownership instead of promoting identity',()=>{
    const owner=records(['coverage','rule','authority','department']);owner.find(r=>r.record_type==='rule')!.ownership_status='NOT_ESTABLISHED';
    expect(buildRoutingContract('CONFIRMED_AUTHORITY',owner,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
    const intake=records(['intake_scope','rule','authority','channel']);intake.find(r=>r.record_type==='intake_scope')!.intake_scope_status='CONFLICTING';
    expect(buildRoutingContract('OFFICIAL_INTAKE_CHANNEL',intake,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
    intake.find(r=>r.record_type==='intake_scope')!.intake_scope_status='VERIFIED';intake.find(r=>r.record_type==='channel')!.identity_status='UNVERIFIED';
    expect(buildRoutingContract('OFFICIAL_INTAKE_CHANNEL',intake,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
  });
  it('questions change the result, but a citizen answer never substitutes for verified records', () => {
    const evidence=records(['coverage','rule','authority','department']);
    expect(buildRoutingContract('CONFIRMED_AUTHORITY',evidence,checkedAnswers(questions,[])).reason_code).toBe('NEEDS_CLARIFICATION');
    expect(buildRoutingContract('CONFIRMED_AUTHORITY',evidence,checkedAnswers(questions,[{questionId:'premises',value:'public_road'}])).resolution_type).toBe('CONFIRMED_AUTHORITY');
    for (const value of ['railway_station','unsure']) expect(buildRoutingContract('CONFIRMED_AUTHORITY',evidence,checkedAnswers(questions,[{questionId:'premises',value}])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
    expect(buildRoutingContract('CONFIRMED_AUTHORITY',[],checkedAnswers(questions,[{questionId:'premises',value:'public_road'}])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
  });
  it('rejects invented answers and preserves bilingual citizen-reported snapshots', () => {
    expect(()=>checkedAnswers(questions,[{questionId:'premises',value:'invented_owner'}])).toThrow();
    expect(()=>checkedAnswers(questions,[{questionId:'unknown',value:'public_road'}])).toThrow();
    expect(checkedAnswers(questions,[{questionId:'premises',value:'unsure'}]).snapshots[0]).toMatchObject({source:'citizen_reported',question:{en:'Where is it?',kn:'ಎಲ್ಲಿದೆ?'}});
  });
  it('rejects incomplete provenance and AI self-verification', () => {
    const evidence=records(['coverage','rule','authority','department']);evidence[0].verified_by='Codex';
    expect(buildRoutingContract('CONFIRMED_AUTHORITY',evidence,checkedAnswers([],[])).resolution_type).toBe('NEEDS_MANUAL_CHECK');
  });
  it('requires a separate ward verification date when validating VERIFIED seed records',()=>{
    const record={verification_status:'VERIFIED' as const,source:'https://official.example.invalid/SAMPLE',source_date:'2026-10-19',verified_by:'Sample Reviewer'};
    expect(checkRecordErrors('wards.geojson',record,'ward_id',true)).toContain("Invalid or missing date ('undefined') for VERIFIED record. Expected YYYY-MM-DD format");
    expect(checkRecordErrors('wards.geojson',{...record,verification_date:'2026-10-19'},'ward_id',true)).toEqual([]);
  });
});

describe('routing service integration without AI', () => {
  beforeEach(()=>{vi.clearAllMocks();db.category.mockResolvedValue({active:true,routing_questions:questions});db.count.mockResolvedValue(0);});
  it('returns manual-check contract and questions when production has no verified authorities; does not load AI', async () => {
    db.wardCount.mockResolvedValue(0);
    const result=await resolveRoutingData(13.02,77.55,'pothole_road_damage',[],true);
    expect(result.status).toBe(503);
    expect(result.body.data).toMatchObject({resolution_type:'NEEDS_MANUAL_CHECK',authority:null,clarification_required:true});
    expect(result.body.data.questions).toHaveLength(1);
    expect(db.query).not.toHaveBeenCalled();
  });
  it('rejects forged answers before any spatial lookup', async () => {
    const result=await resolveRoutingData(13.02,77.55,'pothole_road_damage',[{questionId:'premises',value:'invented_owner'}],true);
    expect(result.status).toBe(400);expect(db.count).not.toHaveBeenCalled();
  });
  it('uses verified record IDs and citizen answers for confirmation without loading AI',async()=>{
    const provenance={verification_status:'VERIFIED',source:'https://official.example.invalid/SAMPLE',verification_date:'2026-10-19',verified_by:'Sample Reviewer'};
    db.count.mockResolvedValue(1);
    db.query.mockResolvedValueOnce([{...provenance,ward_id:'SAMPLE-ward',source_date:'2026-10-19',local_body_id:'SAMPLE-body',local_body_verification_status:'VERIFIED',local_body_source:provenance.source,local_body_verification_date:provenance.verification_date,local_body_verified_by:provenance.verified_by}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{count:1}]);
    db.rules.mockResolvedValue([{...provenance,...reviewedEvidence(),rule_id:'SAMPLE-rule',authority_id:'SAMPLE-authority',department_id:'SAMPLE-department',authority:{...provenance,authority_id:'SAMPLE-authority',name:'SAMPLE authority',submission_channels:[]},department:{...provenance,authority_id:'SAMPLE-authority',department_id:'SAMPLE-department',supported_issue_types:['pothole_road_damage']}}]);
    const result=await resolveRoutingData(13.02,77.55,'pothole_road_damage',[{questionId:'premises',value:'public_road'}],true);
    expect(result.body.data.resolution_type).toBe('CONFIRMED_AUTHORITY');
    expect(result.body.data.evidence).toEqual(expect.arrayContaining([expect.objectContaining({record_id:'SAMPLE-rule',record_type:'rule'})]));
    expect(result.body.data.evidence).toEqual(expect.arrayContaining([expect.objectContaining({record_id:'SAMPLE-body',record_type:'local_body'})]));
    expect(result.body.data.citizen_answers[0].source).toBe('citizen_reported');
  });
});
