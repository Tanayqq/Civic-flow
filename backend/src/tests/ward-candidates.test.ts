import { describe, it, expect } from 'vitest';
import { buildWardCandidates } from '../scripts/import-ward-candidates';

const square = (lng: number, lat: number) => [[[lng, lat], [lng + 0.01, lat], [lng + 0.01, lat + 0.01], [lng, lat + 0.01], [lng, lat]]];
const feature = (properties: any, geometry: any = { type: 'Polygon', coordinates: square(77.59, 12.97) }) => ({ type: 'Feature', properties, geometry });
const opts = { sourceUrl: 'https://data.opencity.in/dataset/gba-wards-delimitation-2025', sourceDate: '2025-11-01', license: 'not stated', importedOn: '2026-11-24' };
const run = (features: any[], o = {}) => buildWardCandidates({ type: 'FeatureCollection', features }, { ...opts, ...o });

describe('ward candidate import', () => {
  it('marks every ward UNVERIFIED and needing manual check, with its source', () => {
    const { candidates } = run([feature({ ward_name: 'Shantinagar', ward_no: '12', corporation: 'Bengaluru Central City Corporation' })]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].properties).toMatchObject({
      ward_id: 'cand-gba2025-central-12', local_body_id: 'lb-blr-central', number: 12, name: 'Shantinagar',
      verification_status: 'UNVERIFIED', needs_manual_check: true, source: opts.sourceUrl, source_date: '2025-11-01',
      source_license: 'not stated', imported_on: '2026-11-24', verified_by: null, verification_date: null,
    });
  });

  it('prefers a corporation field over a zone field, and keeps unassigned wards with the same number apart', () => {
    const { candidates } = run([
      feature({ zone: 'Mahadevapura', corporation: 'Bengaluru East City Corporation', name: 'E', ward_no: 3 }),
      feature({ name: 'X', ward_no: 9 }),
      feature({ name: 'Y', ward_no: 9 }),
    ]);
    expect(candidates.map(c => c.properties.ward_id)).toEqual(['cand-gba2025-east-3', 'cand-gba2025-unassigned-9-f1', 'cand-gba2025-unassigned-9-f2']);
  });

  it('never guesses a corporation it cannot identify', () => {
    const { candidates } = run([
      feature({ name: 'A', ward_no: 1, zone: 'Mahadevapura' }),
      feature({ name: 'B', ward_no: 2, zone: 'North and East' }),
    ]);
    expect(candidates.map(c => c.properties.local_body_id)).toEqual([null, null]);
    expect(candidates[0].properties.manual_check_notes).toMatch(/not identified/);
  });

  it('unwraps single-part MultiPolygons, keeps multi-piece wards, and skips what the seed cannot hold', () => {
    const { candidates, skipped } = run([
      feature({ name: 'One part', ward_no: 1, corporation: 'North' }, { type: 'MultiPolygon', coordinates: [square(77.59, 12.97)] }),
      feature({ name: 'Two parts', ward_no: 2 }, { type: 'MultiPolygon', coordinates: [square(77.59, 12.97), square(77.6, 12.98)] }),
      feature({ name: 'Projected', ward_no: 3 }, { type: 'Polygon', coordinates: square(770000, 1430000) }),
      feature({ name: 'Swapped', ward_no: 4 }, { type: 'Polygon', coordinates: square(12.97, 77.59) }),
      feature({ name: '<b>x</b>', ward_no: 5 }),
      feature({ name: 'No number' }),
      feature({ name: 'Dup', ward_no: 1, corporation: 'North' }),
      feature({ name: 'Open ring', ward_no: 8 }, { type: 'Polygon', coordinates: [square(77.59, 12.97)[0].slice(0, 4)] }),
    ]);
    expect(candidates.map(c => c.properties.name).sort()).toEqual(['One part', 'Two parts']);
    expect(candidates.find(c => c.properties.name === 'One part').geometry.type).toBe('Polygon');
    expect(candidates.find(c => c.properties.name === 'Two parts').geometry.type).toBe('MultiPolygon');
    expect(skipped.map(s => s.index)).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it('refuses to run without a real source, date and licence', () => {
    expect(() => run([], { sourceUrl: 'http://example.test' })).toThrow(/source-url/);
    expect(() => run([], { sourceDate: '2025-02-30' })).toThrow(/source-date/);
    expect(() => run([], { license: ' ' })).toThrow(/license/);
    expect(() => buildWardCandidates({ type: 'Feature' }, opts)).toThrow(/FeatureCollection/);
  });

  it('drops height values so the stored outline is plain lon/lat', () => {
    const xyz = square(77.59, 12.97).map(r => r.map(p => [...p, 920]));
    const { candidates } = run([feature({ name: 'Height', ward_no: 9 }, { type: 'MultiPolygon', coordinates: [xyz, square(77.6, 12.98)] })]);
    expect(candidates[0].geometry.coordinates[0][0].every((p: number[]) => p.length === 2)).toBe(true);
  });

  it('uses explicit field names when given', () => {
    const { candidates } = run([feature({ WNAME: 'Custom', WNO: 7, CORP: 'West' })], { nameField: 'WNAME', numberField: 'WNO', corporationField: 'CORP' });
    expect(candidates[0].properties).toMatchObject({ ward_id: 'cand-gba2025-west-7', local_body_id: 'lb-blr-west' });
  });
});
