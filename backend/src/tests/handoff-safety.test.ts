import { reviewedEvidence } from './evidence-fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
const mocks = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn(), getFileBuffer: vi.fn(), resolve: vi.fn() }));
vi.mock('../infrastructure/db', () => ({ prisma: { complaint: { findFirst: mocks.findFirst, update: mocks.update } } }));
vi.mock('../modules/authority/authority.controller', () => ({ resolveRoutingData: mocks.resolve }));
vi.mock('../infrastructure/providers/storage.provider', () => ({ storageProvider: { getFileBuffer: mocks.getFileBuffer },
  MAX_FILE_SIZE_BYTES: 15 * 1024 * 1024, verifyMagicBytes: (bytes: Buffer) => bytes[0] === 0xff }));
import { prepareHandoff, markFiled, addReference } from '../modules/complaint/complaint.controller';

const bytes = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const evidence = { file_path: 'evidence/photo', file_size: bytes.length, mime_type: 'image/jpeg', server_sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
const complaint = () => ({ id: 'complaint', civicflow_id: 'CF-test', status: 'DRAFT', category: { active: true, code: 'pothole_road_damage', name_en: 'Road damage' },
  location_lat: 13.3, location_lng: 77.1, description: 'Citizen description', evidence: [evidence] });
const route = () => ({ status: 200, body: { data: { resolution_type:'CONFIRMED_AUTHORITY', evidence:[], resolved: true, routing_confidence: 'HIGH', authority: { id: 'authority', name: 'Verified test authority' },
  department: { id: 'department' }, channels: [{ ...reviewedEvidence('https://official.example/file'), active: true, authority_id: 'authority', method: 'manual', verification_status: 'VERIFIED',
    source: 'https://official.example/responsibility', verification_date: '2026-10-19', verified_by: 'Sample Reviewer',
    link_checked_at: '2026-10-19', evidence_ref: 'SAMPLE test evidence', exact_category_label: 'SAMPLE road damage', supported_issue_types: ['pothole_road_damage'], endpoint_ref: 'https://official.example/file' }] } } });
function response() { const res: any = { status: vi.fn(), json: vi.fn() }; res.status.mockReturnValue(res); return res; }
const req: any = { params: { id: 'complaint' }, user: { userId: 'owner' }, body: { reference: 'REF-1' } };

describe('Verified handoff safety boundary', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.findFirst.mockResolvedValue(complaint()); mocks.getFileBuffer.mockResolvedValue(bytes);
    mocks.resolve.mockResolvedValue(route()); mocks.update.mockResolvedValue({ status: 'READY_TO_FILE' }); });
  it('refuses missing evidence without resolving or changing draft state', async () => {
    mocks.findFirst.mockResolvedValue({ ...complaint(), evidence: [] }); const res = response(); await prepareHandoff(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(409); expect(mocks.update).not.toHaveBeenCalled(); expect(mocks.resolve).not.toHaveBeenCalled();
  });
  it('refuses pending placeholder hashes and missing objects', async () => {
    mocks.findFirst.mockResolvedValue({ ...complaint(), evidence: [{ ...evidence, server_sha256: '0'.repeat(64) }] });
    const res = response(); await prepareHandoff(req, res, vi.fn()); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'EVIDENCE_NOT_FINALIZED' }) }));
    expect(mocks.update).not.toHaveBeenCalled();
    mocks.getFileBuffer.mockRejectedValue(new Error('private storage error')); await prepareHandoff(req, response(), vi.fn()); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('never fabricates an authority when strict resolution fails', async () => {
    mocks.resolve.mockResolvedValue({ status: 503, body: {} }); const res = response(); await prepareHandoff(req, res, vi.fn());
    expect(mocks.resolve).toHaveBeenCalledWith(13.3, 77.1, 'pothole_road_damage', [], true, undefined);
    expect(mocks.update).not.toHaveBeenCalled(); expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code: 'AUTHORITY_NOT_VERIFIED' }) }));
  });
  it.each(['inactive', 'unverified', 'wrong-authority', 'wrong-category', 'missing-source', 'unsafe-url'])('rejects %s channels', async kind => {
    const result = route(); const channel = result.body.data.channels[0];
    if (kind === 'inactive') channel.active = false;
    if (kind === 'unverified') channel.identity_status = 'UNVERIFIED';
    if (kind === 'wrong-authority') channel.authority_id = 'other';
    if (kind === 'wrong-category') channel.supported_issue_types = ['other'];
    if (kind === 'missing-source') channel.source = '';
    if (kind === 'unsafe-url') channel.endpoint_ref = 'javascript:alert(1)';
    mocks.resolve.mockResolvedValue(result); const res = response(); await prepareHandoff(req, res, vi.fn());
    expect(mocks.update).not.toHaveBeenCalled(); expect(res.status).toHaveBeenCalledWith(409);
  });
  it('prepares from verified server routing without claiming an official submission', async () => {
    const res = response(); const next = vi.fn(); await prepareHandoff(req, res, next); expect(next).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'READY_TO_FILE', status_history: { create: expect.objectContaining({ is_verified: false }) } }) }));
    const payload = res.json.mock.calls[0][0]; expect(payload.data.handoffPackage.channelEndpoint).toBe('https://official.example/file');
    expect(payload.data.handoffPackage.preparedTextToCopy).toContain('Unknown (needs manual check)');
    expect(JSON.stringify(payload)).not.toContain('Sahaaya');
  });
  it('repeated preparation does not duplicate readiness history', async () => {
    mocks.findFirst.mockResolvedValue({ ...complaint(), status: 'READY_TO_FILE' }); await prepareHandoff(req, response(), vi.fn());
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({data:{routing_evidence:expect.any(Object)}}));
    expect(mocks.update.mock.calls[0][0].data.status_history).toBeUndefined();
  });
  it('rejects stale persisted answers when a question definition changes', async () => {
    mocks.findFirst.mockResolvedValue({...complaint(),routing_answers:[{questionId:'premises',value:'public_road',question:{en:'Old wording',kn:'ಹಳೆಯ'},answer:{en:'Public road',kn:'ರಸ್ತೆ'},source:'citizen_reported'}],category:{...complaint().category,routing_questions:[{id:'premises',text:{en:'New wording',kn:'ಹೊಸ'},options:[{value:'public_road',en:'Public road',kn:'ರಸ್ತೆ'},{value:'unsure',en:'Not sure',kn:'ಖಚಿತವಿಲ್ಲ',requires_manual_check:true}]}]}});
    const res=response();await prepareHandoff(req,res,vi.fn());
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({error:expect.objectContaining({code:'STALE_ROUTING_ANSWERS'})}));
    expect(mocks.resolve).not.toHaveBeenCalled();expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not regress filed complaints or let an unprepared draft be marked filed', async () => {
    mocks.findFirst.mockResolvedValue({ ...complaint(), status: 'FILED_BY_CITIZEN' }); await prepareHandoff(req, response(), vi.fn());
    mocks.findFirst.mockResolvedValue(complaint()); const res = response(); await markFiled(req, res, vi.fn()); expect(res.status).toHaveBeenCalledWith(409); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('does not update another citizen reference', async () => {
    mocks.findFirst.mockResolvedValue(null); const res = response(); await addReference(req, res, vi.fn());
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { id: 'complaint', user_id: 'owner' } });
    expect(res.status).toHaveBeenCalledWith(404); expect(mocks.update).not.toHaveBeenCalled();
  });
});
