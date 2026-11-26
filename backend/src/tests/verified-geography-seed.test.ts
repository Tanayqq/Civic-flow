import { describe, it, expect } from 'vitest';
import { selectVerifiedGeography } from '../infrastructure/seed-loader';

const ok = { verification_status: 'VERIFIED', source: 'https://official.example.invalid/x', verification_date: '2026-11-20', verified_by: 'Sample Reviewer' };
const polygon = { type: 'Polygon', coordinates: [[[77.59, 12.97], [77.6, 12.97], [77.6, 12.98], [77.59, 12.97]]] };
const ward = (id: string, lb: string, status = 'VERIFIED', geometry: any = polygon) =>
  ({ type: 'Feature', geometry, properties: { ...ok, ward_id: id, local_body_id: lb, number: 1, name: id, source_date: '2025-12-08', verification_status: status } });
const seed = () => ({
  states: [{ state_id: 'st', name: 'S', code: 'S', verification_status: 'UNVERIFIED' }, { state_id: 'st-sample', verification_status: 'SAMPLE' }],
  districts: [{ district_id: 'd', state_id: 'st', verification_status: 'UNVERIFIED' }, { district_id: 'd-sample', state_id: 'st-sample', verification_status: 'SAMPLE' }],
  apexBodies: [{ ...ok, apex_id: 'apex', state_id: 'st', official_website: 'https://apex.example.invalid' }, { apex_id: 'apex-unv', state_id: 'st', verification_status: 'UNVERIFIED' }],
  localBodies: [
    { ...ok, local_body_id: 'lb', apex_id: 'apex', district_id: 'd', official_website: 'https://lb.example.invalid' },
    { local_body_id: 'lb-unv', apex_id: 'apex', district_id: 'd', verification_status: 'UNVERIFIED' },
    { ...ok, local_body_id: 'lb-bad-apex', apex_id: 'apex-unv', district_id: 'd', official_website: 'https://x.example.invalid' },
    { ...ok, local_body_id: 'lb-sample-district', apex_id: 'apex', district_id: 'd-sample', official_website: 'https://y.example.invalid' },
  ],
  wardFeatures: [ward('w1', 'lb'), ward('w-unv', 'lb', 'UNVERIFIED'), ward('w-sample', 'lb', 'SAMPLE'), ward('w-orphan', 'lb-unv'),
    ward('w-multi', 'lb', 'VERIFIED', { type: 'MultiPolygon', coordinates: [polygon.coordinates, polygon.coordinates] })],
});

describe('verified-only geography seed', () => {
  it('keeps only verified wards under verified corporations, with their parents, and never SAMPLE', () => {
    const r = selectVerifiedGeography(seed());
    expect(r.wards.map(w => w.properties.ward_id)).toEqual(['w1', 'w-multi']);
    expect(r.localBodies.map(l => l.local_body_id)).toEqual(['lb']);
    expect(r.apexBodies.map(a => a.apex_id)).toEqual(['apex']);
    expect(r.districts.map(d => d.district_id)).toEqual(['d']);
    expect(r.states.map(s => s.state_id)).toEqual(['st']);
    expect(r.states[0].verification_status).toBe('UNVERIFIED');
    expect(r.skipped).toEqual(expect.arrayContaining(['local body lb-unv', 'local body lb-bad-apex', 'local body lb-sample-district',
      'ward w-unv', 'ward w-sample', 'ward w-orphan']));
  });

  it('refuses to load a VERIFIED record that fails production checks', () => {
    const s = seed();
    s.wardFeatures[0].properties.verified_by = 'TODO: human verifier';
    expect(() => selectVerifiedGeography(s)).toThrow(/production checks/);
    const broken = seed();
    broken.wardFeatures[0].geometry = { type: 'Polygon', coordinates: [[[77.59]]] };
    expect(() => selectVerifiedGeography(broken)).toThrow(/closed lon\/lat rings/);
    const noCoords = seed();
    noCoords.wardFeatures[0].geometry = { type: 'MultiPolygon' } as any;
    expect(() => selectVerifiedGeography(noCoords)).toThrow(/closed lon\/lat rings/);
  });

  it('loads the real repository data: all 369 wards, 5 corporations', async () => {
    const fs = await import('fs'); const path = await import('path');
    const read = (f: string) => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../authority-data', f), 'utf8'));
    const r = selectVerifiedGeography({ states: read('states.json'), districts: read('districts.json'), apexBodies: read('apex-bodies.json'),
      localBodies: read('local-bodies.json'), wardFeatures: read('wards.geojson').features });
    expect(r.wards).toHaveLength(369);
    expect(r.localBodies).toHaveLength(5);
  });
});

describe('seed validator ward shape', () => {
  it('accepts plain lon/lat Polygon and MultiPolygon, rejects malformed or 3D outlines', async () => {
    const { isValidWardShape } = await import('../scripts/validate-seed-data');
    expect(isValidWardShape(polygon)).toBe(true);
    expect(isValidWardShape({ type: 'MultiPolygon', coordinates: [polygon.coordinates, polygon.coordinates] })).toBe(true);
    expect(isValidWardShape({ type: 'MultiPolygon' })).toBe(false);
    expect(isValidWardShape({ type: 'MultiPolygon', coordinates: [] })).toBe(false);
    expect(isValidWardShape({ type: 'MultiPolygon', coordinates: [polygon.coordinates.map(r => r.map(p => [...p, 900]))] })).toBe(false);
    expect(isValidWardShape({ type: 'Polygon', coordinates: [[[77.59, 12.97], [77.6, 12.97], [77.6, 12.98]]] })).toBe(false);
  });
});

describe('verified-only routing seed', () => {
  const ev = { reviewer: 'Sample Reviewer', date_checked: '2026-11-20', evidence_ref: 'https://official.example.invalid/evidence' };
  const ready = { ...ev, active: true, identity_status: 'VERIFIED', intake_scope_status: 'NOT_ESTABLISHED', ownership_status: 'VERIFIED',
    official_url_checked: 'https://official.example.invalid', page_loaded_ok: true, ownership_statement: 'Responsible under the Act.',
    source: 'https://official.example.invalid/act', verified_by: 'Sample Reviewer', verification_date: '2026-11-20' };
  const seedRouting = () => ({
    authorities: [{ ...ok, authority_id: 'a', local_body_id: 'lb', official_website: 'https://a.example.invalid' },
      { ...ok, authority_id: 'a-other-lb', local_body_id: 'lb-missing', official_website: 'https://b.example.invalid' },
      { authority_id: 'a-unv', verification_status: 'UNVERIFIED' }],
    departments: [{ ...ok, department_id: 'd', authority_id: 'a' }, { ...ok, department_id: 'd-orphan', authority_id: 'a-unv' }],
    channels: [{ ...ready, channel_id: 'c', authority_id: 'a', verification_status: 'UNVERIFIED' },
      { ...ready, channel_id: 'c-inactive', authority_id: 'a', active: false },
      { ...ready, channel_id: 'c-unreviewed', authority_id: 'a', ownership_status: 'UNVERIFIED' }],
    rules: [{ ...ready, rule_id: 'r', authority_id: 'a', department_id: 'd', local_body_id: 'lb', verification_status: 'VERIFIED' },
      { ...ready, rule_id: 'r-bad-dept', authority_id: 'a', department_id: 'd-orphan', local_body_id: 'lb', verification_status: 'VERIFIED' },
      { ...ready, rule_id: 'r-conflict', authority_id: 'a', department_id: 'd', local_body_id: 'lb', verification_status: 'VERIFIED', active: false, ownership_status: 'CONFLICTING' }],
  });

  it('loads only ready channels and rules hanging off loaded, verified records', async () => {
    const { selectVerifiedRouting } = await import('../infrastructure/seed-loader');
    const r = selectVerifiedRouting(seedRouting(), new Set(['lb']));
    expect(r.authorities.map(a => a.authority_id)).toEqual(['a']);
    expect(r.departments.map(d => d.department_id)).toEqual(['d']);
    expect(r.channels.map(c => c.channel_id)).toEqual(['c']);
    expect(r.rules.map(x => x.rule_id)).toEqual(['r']);
    expect(r.skipped).toEqual(expect.arrayContaining(['authorities a-other-lb', 'submission-channels c-inactive', 'submission-channels c-unreviewed', 'routing-rules r-bad-dept', 'routing-rules r-conflict']));
  });

  it('refuses a VERIFIED authority that fails production checks', async () => {
    const { selectVerifiedRouting } = await import('../infrastructure/seed-loader');
    const s = seedRouting(); s.authorities[0].verified_by = 'TODO: human verifier';
    expect(() => selectVerifiedRouting(s, new Set(['lb']))).toThrow(/production checks/);
  });

  it('real repository data: corporation rules incl. storm drains, BWSSB pipe-leak-only rules, nothing for BESCOM', async () => {
    const fs = await import('fs'); const path = await import('path');
    const { selectVerifiedRouting } = await import('../infrastructure/seed-loader');
    const read = (f: string) => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../authority-data', f), 'utf8'));
    const lbs = new Set<string>(read('local-bodies.json').map((l: any) => l.local_body_id));
    const r = selectVerifiedRouting({ authorities: read('authorities.json'), departments: read('departments.json'), channels: read('submission-channels.json'), rules: read('routing-rules.json') }, lbs);
    const corp = r.rules.filter(x => x.authority_id.endsWith('-corp') && x.condition === 'default'), water = r.rules.filter(x => x.authority_id === 'auth-bwssb');
    const drains = r.rules.filter(x => x.department_id.startsWith('dept-drains-'));
    expect(r.rules).toHaveLength(35);
    expect(new Set(corp.map(x => x.issue_type))).toEqual(new Set(['pothole_road_damage', 'garbage_dumping', 'streetlight_fault']));
    expect(corp).toHaveLength(15);
    expect(new Set(drains.map(x => x.condition))).toEqual(new Set(['answer:water_observation=rainwater_drain', 'answer:opening_observation=rainwater_drain_slab']));
    expect(drains).toHaveLength(10);
    expect(water.filter(x => x.condition === 'answer:water_observation=pipe_leak')).toHaveLength(5);
    expect(water.filter(x => x.condition === 'answer:water_observation=overflow')).toHaveLength(5);
    expect(water.every(x => x.issue_type === 'water_leakage_sewage')).toBe(true);
    expect(r.rules.some(x => x.authority_id === 'auth-bescom')).toBe(false);
    expect(r.channels.map(c => c.endpoint_ref).sort()).toEqual([...Array(5).fill('tel:1533'), 'tel:1916']);
  });
});
