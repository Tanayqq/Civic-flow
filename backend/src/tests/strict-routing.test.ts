import { reviewedEvidence } from './evidence-fixtures';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({ count: vi.fn(), query: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock('../infrastructure/db', () => ({ prisma: { authority: { count: db.count }, $queryRawUnsafe: db.query,
  routingRule: { findMany: db.findMany, findFirst: db.findFirst } } }));
import { resolveAuthorityData } from '../modules/authority/authority.controller';
const verified = { verification_status: 'VERIFIED', source: 'https://official.example/scope', verification_date: '2026-10-19', verified_by: 'test verifier' };
const ward = { ...verified, source_date: '2026-10-19', ward_id: 'ward', local_body_id: 'body',
  local_body_verification_status: 'VERIFIED', local_body_source: verified.source, local_body_verification_date: verified.verification_date, local_body_verified_by: verified.verified_by };
const rule = () => ({ ...verified,...reviewedEvidence(), authority_id:'authority',department_id:'department', authority: { ...verified, authority_id: 'authority', submission_channels: [] },
  department: { ...verified, authority_id:'authority', department_id: 'department', supported_issue_types: ['pothole_road_damage'] } });
describe('Strict handoff responsibility lookup', () => {
  beforeEach(() => { vi.clearAllMocks(); db.count.mockResolvedValue(1); db.query.mockResolvedValueOnce([ward]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 1 }]); db.findMany.mockResolvedValue([rule()]); });
  it('uses only verified default routing rules and verified linked records', async () => {
    const result = await resolveAuthorityData(13.3, 77.1, 'pothole_road_damage', true, true);
    expect(result.body.data.resolved).toBe(true);
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ condition: { in: ['default'] }, verification_status: 'VERIFIED',
      authority: { verification_status: 'VERIFIED' }, department: { verification_status: 'VERIFIED' } }), take: 2 }));
  });
  it('lets a rule apply only when the citizen gave its answer', async () => {
    await resolveAuthorityData(13.3, 77.1, 'water_leakage_sewage', true, true, [{ questionId: 'water_observation', value: 'pipe_leak' }]);
    expect(db.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ condition: { in: ['default', 'answer:water_observation=pipe_leak'] } }) }));
  });
  it('refuses multiple rules instead of selecting the first authority', async () => {
    db.findMany.mockResolvedValue([rule(), rule()]); const result = await resolveAuthorityData(13.3, 77.1, 'pothole_road_damage', true, true);
    expect(result.body.data.resolved).toBe(false); expect(result.body.data.authority).toBeNull();
  });
  it('refuses VERIFIED labels that have no provenance', async () => {
    db.findMany.mockResolvedValue([{ ...rule(), source: '' }]); const result = await resolveAuthorityData(13.3, 77.1, 'pothole_road_damage', true, true);
    expect(result.body.data.resolved).toBe(false);
  });
  it('does not ignore a failed spatial lookup even when ward coverage matches', async () => {
    db.query.mockReset().mockResolvedValueOnce([ward]).mockRejectedValueOnce(new Error('untrusted database detail')).mockResolvedValueOnce([{ count: 1 }]);
    const result = await resolveAuthorityData(13.3, 77.1, 'pothole_road_damage', true, true);
    expect(result.body.data.resolved).toBe(false); expect(db.findMany).not.toHaveBeenCalled();
  });
  it('rejects overlapping verified wards', async () => {
    db.query.mockReset().mockResolvedValueOnce([ward, ward]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 2 }]);
    const result = await resolveAuthorityData(13.3, 77.1, 'pothole_road_damage', true, true); expect(result.body.data.resolved).toBe(false);
  });
  it('rejects a department attached to a different authority', async () => {
    const mismatched=rule();mismatched.department.authority_id='other';db.findMany.mockResolvedValue([mismatched]);
    const result=await resolveAuthorityData(13.3,77.1,'pothole_road_damage',true,true);
    expect(result.body.data.resolved).toBe(false);
  });
  it('does not substitute a ward source date for a missing review date', async () => {
    db.query.mockReset().mockResolvedValueOnce([{...ward,verification_date:null}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{count:1}]);
    const result=await resolveAuthorityData(13.3,77.1,'pothole_road_damage',true,true);
    expect(result.body.data.resolved).toBe(false);
    expect(result.body.data.evidence[0]).toMatchObject({source_date:'2026-10-19',verification_date:null});
  });
});
