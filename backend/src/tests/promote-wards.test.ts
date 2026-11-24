import { describe, it, expect } from 'vitest';
import { promoteWards } from '../scripts/promote-ward-candidates';

const geometry = { type: 'Polygon', coordinates: [[[77.59, 12.97], [77.6, 12.97], [77.6, 12.98], [77.59, 12.97]]] };
const cand = (corp: string | null, n: number) => ({
  type: 'Feature', geometry,
  properties: { ward_id: corp ? `cand-gba2025-${corp}-${n}` : `cand-gba2025-unassigned-${n}-f0`, local_body_id: corp ? `lb-blr-${corp}` : null, number: n, name: `Ward ${n}`,
    verification_status: 'UNVERIFIED', source: 'https://data.opencity.in/x', source_date: '2025-12-08', source_license: 'Public Domain' },
});
const candidates = { type: 'FeatureCollection', features: [cand('central', 25), cand('central', 26), cand('east', 34), cand(null, 9)] };
const sample = { type: 'Feature', geometry, properties: { ward_id: 'ward-blr-111', verification_status: 'SAMPLE' } };
const wards = () => ({ type: 'FeatureCollection', features: [sample] });
const base = { verifiedBy: 'Asha Rao', evidenceUrl: 'https://gba.karnataka.gov.in/notification.pdf', verificationDate: '2026-11-20' };

describe('ward promotion', () => {
  it('promotes chosen wards as VERIFIED with the verifier, evidence and original source', () => {
    const r = promoteWards(candidates, wards(), { ...base, wardIds: ['cand-gba2025-central-25'] });
    expect(r.promoted).toEqual(['ward-gba2025-central-25']);
    expect(r.wards.features[1].properties).toEqual({
      ward_id: 'ward-gba2025-central-25', local_body_id: 'lb-blr-central', number: 25, name: 'Ward 25', verification_status: 'VERIFIED',
      source: base.evidenceUrl, source_date: '2025-12-08', verified_by: 'Asha Rao', verification_date: '2026-11-20',
      candidate_source: 'https://data.opencity.in/x', source_license: 'Public Domain',
    });
    expect(r.remainingSamples).toEqual(['ward-blr-111']);
  });

  it('promotes a whole corporation, updates on re-run, and drops samples only when asked', () => {
    const first = promoteWards(candidates, wards(), { ...base, corporation: 'central' });
    expect(first.promoted).toEqual(['ward-gba2025-central-25', 'ward-gba2025-central-26']);
    const again = promoteWards(candidates, first.wards, { ...base, corporation: 'central', dropSamples: true });
    expect(again.updated).toHaveLength(2);
    expect(again.promoted).toEqual([]);
    expect(again.droppedSamples).toEqual(['ward-blr-111']);
    expect(again.wards.features.map((f: any) => f.properties.ward_id)).toEqual(['ward-gba2025-central-25', 'ward-gba2025-central-26']);
  });

  it('refuses without a real verifier, official link, past date or one clear selection', () => {
    const w = wards();
    expect(() => promoteWards(candidates, w, { ...base, verifiedBy: 'TODO', all: true })).toThrow(/verified-by/);
    expect(() => promoteWards(candidates, w, { ...base, verifiedBy: 'CivicFlow Core Team', all: true })).toThrow(/verified-by/);
    expect(() => promoteWards(candidates, w, { ...base, evidenceUrl: 'http://x', all: true })).toThrow(/evidence-url/);
    expect(() => promoteWards(candidates, w, { ...base, verificationDate: '2999-01-01', all: true })).toThrow(/date/);
    expect(() => promoteWards(candidates, w, { ...base, all: true, corporation: 'east' })).toThrow(/exactly one/);
    expect(() => promoteWards(candidates, w, { ...base, corporation: 'gotham' })).toThrow(/corporation/);
    expect(() => promoteWards(candidates, w, { ...base, wardIds: ['cand-nope'] })).toThrow(/Unknown/);
    expect(() => promoteWards(candidates, w, { ...base, all: true })).toThrow(/Assign a city corporation/);
    const broken = { type: 'FeatureCollection', features: [{ ...cand('west', 1), geometry: { type: 'Polygon', coordinates: [[[77.59, 12.97]]] } }] };
    expect(() => promoteWards(broken, w, { ...base, all: true })).toThrow(/closed rings/);
    const multi = { type: 'FeatureCollection', features: [{ ...cand('west', 2), geometry: { type: 'MultiPolygon', coordinates: [geometry.coordinates, geometry.coordinates] } }] };
    expect(promoteWards(multi, wards(), { ...base, all: true }).promoted).toEqual(['ward-gba2025-west-2']);
    const xyz = geometry.coordinates.map(r => r.map(p => [...p, 900]));
    const withHeight = { type: 'FeatureCollection', features: [{ ...cand('west', 3), geometry: { type: 'MultiPolygon', coordinates: [xyz] } }] };
    expect(() => promoteWards(withHeight, wards(), { ...base, all: true })).toThrow(/closed rings/);
    const noCoords = { type: 'FeatureCollection', features: [{ ...cand('west', 4), geometry: { type: 'MultiPolygon' } }] };
    expect(() => promoteWards(noCoords, wards(), { ...base, all: true })).toThrow(/closed rings/);
    expect(w.features).toHaveLength(1);
  });
});
