import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({ count: vi.fn(), query: vi.fn(), findMany: vi.fn() }));
vi.mock('../infrastructure/db', () => ({ prisma: { authority: { count: db.count }, $queryRawUnsafe: db.query, routingRule: { findMany: db.findMany } } }));
import { resolveAuthorityData } from '../modules/authority/authority.controller';

const provenance = { verification_status: 'VERIFIED', source: 'https://official.example/scope', verification_date: '2026-10-19', verified_by: 'test verifier' };
const ward = { ...provenance, ward_id: 'w1', number: '12', name: 'Ward name', local_body_id: 'b1', local_body_name: 'Corporation', local_body_region_code: 'KA',
  local_body_verification_status: 'VERIFIED', local_body_source: provenance.source, local_body_verification_date: provenance.verification_date, local_body_verified_by: provenance.verified_by };
const resolve = () => resolveAuthorityData(12.9, 77.6, 'pothole_road_damage', true, true);
const spatial = (wards: unknown[], verifiedBoundaries: number) => db.query.mockReset()
  .mockResolvedValueOnce(wards).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: verifiedBoundaries }]);

// Screens read these exact fields, so the whole reply is pinned rather than single values.
describe('routing reply when no authority can be confirmed', () => {
  beforeEach(() => { vi.clearAllMocks(); db.count.mockResolvedValue(1); db.findMany.mockResolvedValue([]); });
  const empty = { resolved: false, routing_confidence: 'MANUAL_CHECK', is_unverified: false, authority: null, department: null, local_body: null, ward: null, channels: [] };

  it.each([
    [0, 'Coverage could not be verified; routing needs manual checking.'],
    [3, 'Location is outside verified coverage boundaries; routing needs manual checking.'],
  ])('outside every boundary, %i verified boundaries on record', async (verifiedBoundaries, explanation) => {
    spatial([], verifiedBoundaries);
    expect(await resolve()).toEqual({ status: 200, body: { success: true, phase_status: 'PHASE_1_STUB', data: { ...empty, explanation } } });
  });

  it('never says "outside" when a boundary lookup failed', async () => {
    db.query.mockReset().mockRejectedValueOnce(new Error('db')).mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: 3 }]);
    expect(await resolve()).toEqual({ status: 200, body: { success: true, phase_status: 'PHASE_1_STUB',
      data: { ...empty, explanation: 'Coverage lookup could not be completed; routing needs manual checking.' } } });
  });

  it('known ward without a rule still names the ward and corporation', async () => {
    spatial([ward], 1);
    const { body } = await resolve();
    expect(body.data).toMatchObject({ ...empty, reason_code: 'NO_MATCHING_RULE',
      local_body: { id: 'b1', name: 'Corporation', region_code: 'KA' },
      ward: { id: 'w1', number: '12', name: 'Ward name', ward_source: 'official_polygon' } });
    expect(body.data.ward).not.toHaveProperty('is_unverified');
  });
});
