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
    ward('w-multi', 'lb', 'VERIFIED', { type: 'MultiPolygon', coordinates: [] })],
});

describe('verified-only geography seed', () => {
  it('keeps only verified wards under verified corporations, with their parents, and never SAMPLE', () => {
    const r = selectVerifiedGeography(seed());
    expect(r.wards.map(w => w.properties.ward_id)).toEqual(['w1']);
    expect(r.localBodies.map(l => l.local_body_id)).toEqual(['lb']);
    expect(r.apexBodies.map(a => a.apex_id)).toEqual(['apex']);
    expect(r.districts.map(d => d.district_id)).toEqual(['d']);
    expect(r.states.map(s => s.state_id)).toEqual(['st']);
    expect(r.states[0].verification_status).toBe('UNVERIFIED');
    expect(r.skipped).toEqual(expect.arrayContaining(['local body lb-unv', 'local body lb-bad-apex', 'local body lb-sample-district',
      'ward w-unv', 'ward w-sample', 'ward w-orphan', 'ward w-multi']));
  });

  it('refuses to load a VERIFIED record that fails production checks', () => {
    const s = seed();
    s.wardFeatures[0].properties.verified_by = 'TODO: human verifier';
    expect(() => selectVerifiedGeography(s)).toThrow(/production checks/);
    const broken = seed();
    broken.wardFeatures[0].geometry = { type: 'Polygon', coordinates: [[[77.59]]] };
    expect(() => selectVerifiedGeography(broken)).toThrow(/closed lon\/lat rings/);
  });

  it('loads the real repository data: 358 wards, 5 corporations', async () => {
    const fs = await import('fs'); const path = await import('path');
    const read = (f: string) => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../authority-data', f), 'utf8'));
    const r = selectVerifiedGeography({ states: read('states.json'), districts: read('districts.json'), apexBodies: read('apex-bodies.json'),
      localBodies: read('local-bodies.json'), wardFeatures: read('wards.geojson').features });
    expect(r.wards).toHaveLength(358);
    expect(r.localBodies).toHaveLength(5);
  });
});
