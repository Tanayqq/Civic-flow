import fs from 'fs';
import path from 'path';
import { checkRecordErrors, isPersonalName, reviewToday } from './validate-seed-data';

// Moves ward candidates a named person has checked against an official notification into wards.geojson as VERIFIED.
// Dry run by default; --apply writes. Re-running is safe: an already-promoted ward is updated in place.

const DATA_DIR = path.resolve(__dirname, '../../../authority-data');
const CANDIDATES = path.join(DATA_DIR, 'candidates/gba-wards-2025.geojson');
const WARDS = path.join(DATA_DIR, 'wards.geojson');

export interface PromoteOptions {
  verifiedBy: string;
  evidenceUrl: string;
  verificationDate: string;
  wardIds?: string[];
  corporation?: string;
  all?: boolean;
  dropSamples?: boolean;
}

export interface PromoteResult {
  wards: any;
  promoted: string[];
  updated: string[];
  droppedSamples: string[];
  remainingSamples: string[];
}

const isPosition = (p: unknown): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const isClosedRing = (r: unknown) => Array.isArray(r) && r.length >= 4 && r.every(isPosition) && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
export const isValidPolygon = (g: any) => g?.type === 'Polygon' && Array.isArray(g.coordinates) && g.coordinates.length > 0 && g.coordinates.every(isClosedRing);

const CORPORATIONS = new Set(['central', 'north', 'south', 'east', 'west']);

export function promoteWards(candidates: any, wards: any, opts: PromoteOptions): PromoteResult {
  if (!isPersonalName(opts.verifiedBy)) throw new Error('--verified-by must be the real name of the person who checked the wards');
  if (!/^https:\/\/\S+$/.test(opts.evidenceUrl)) throw new Error('--evidence-url must be the https:// link to the official notification you checked against');
  const today = reviewToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.verificationDate) || new Date(`${opts.verificationDate}T00:00:00Z`).toISOString().slice(0, 10) !== opts.verificationDate || opts.verificationDate > today) {
    throw new Error('--date must be a real date (YYYY-MM-DD), not in the future');
  }
  const selectors = [opts.all, opts.corporation, opts.wardIds?.length].filter(Boolean).length;
  if (selectors !== 1) throw new Error('Choose exactly one of --ward-ids, --corporation or --all');
  if (opts.corporation && !CORPORATIONS.has(opts.corporation)) throw new Error('--corporation must be central, north, south, east or west');
  if (candidates?.type !== 'FeatureCollection' || !Array.isArray(candidates.features)) throw new Error('Candidates file is not a FeatureCollection');
  if (wards?.type !== 'FeatureCollection' || !Array.isArray(wards.features)) throw new Error('wards.geojson is not a FeatureCollection');

  const byId = new Map(candidates.features.map((f: any) => [f?.properties?.ward_id, f]));
  let chosen: any[];
  if (opts.wardIds?.length) {
    const missing = opts.wardIds.filter(id => !byId.has(id));
    if (missing.length) throw new Error(`Unknown candidate ward ids: ${missing.join(', ')}`);
    chosen = opts.wardIds.map(id => byId.get(id));
  } else {
    chosen = candidates.features.filter((f: any) => opts.all || f.properties.ward_id.startsWith(`cand-gba2025-${opts.corporation}-`));
  }
  if (!chosen.length) throw new Error('No candidates matched');
  const unassigned = chosen.filter(f => !f.properties.local_body_id).map(f => f.properties.ward_id);
  if (unassigned.length) throw new Error(`Assign a city corporation before promoting: ${unassigned.join(', ')}`);

  const existing = wards.features as any[];
  const index = new Map(existing.map((f, i) => [f?.properties?.ward_id, i]));
  const promoted: string[] = [];
  const updated: string[] = [];
  for (const cand of chosen) {
    const p = cand.properties;
    const wardId = p.ward_id.replace(/^cand-/, 'ward-');
    const props = {
      ward_id: wardId,
      local_body_id: p.local_body_id,
      number: p.number,
      name: p.name,
      verification_status: 'VERIFIED',
      source: opts.evidenceUrl,
      source_date: p.source_date,
      verified_by: opts.verifiedBy.trim(),
      verification_date: opts.verificationDate,
      candidate_source: p.source,
      source_license: p.source_license,
    };
    const errors = checkRecordErrors('wards.geojson', props as any, 'ward_id', true);
    if (!isValidPolygon(cand.geometry)) errors.push('geometry must be a Polygon of closed rings with at least 4 lon/lat positions');
    if (errors.length) throw new Error(`${wardId} would fail seed validation: ${errors.join('; ')}`);
    const feature = { type: 'Feature', properties: props, geometry: cand.geometry };
    if (index.has(wardId)) { existing[index.get(wardId)!] = feature; updated.push(wardId); }
    else { index.set(wardId, existing.push(feature) - 1); promoted.push(wardId); }
  }

  const samples = existing.filter(f => f?.properties?.verification_status === 'SAMPLE').map(f => f.properties.ward_id);
  const features = opts.dropSamples ? existing.filter(f => f?.properties?.verification_status !== 'SAMPLE') : existing;
  return {
    wards: { ...wards, features },
    promoted, updated,
    droppedSamples: opts.dropSamples ? samples : [],
    remainingSamples: opts.dropSamples ? [] : samples,
  };
}

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

if (require.main === module) {
  try {
    const result = promoteWards(JSON.parse(fs.readFileSync(CANDIDATES, 'utf8')), JSON.parse(fs.readFileSync(WARDS, 'utf8')), {
      verifiedBy: arg('verified-by') ?? '',
      evidenceUrl: arg('evidence-url') ?? '',
      verificationDate: arg('date') ?? reviewToday(),
      wardIds: arg('ward-ids')?.split(',').map(s => s.trim()).filter(Boolean),
      corporation: arg('corporation')?.toLowerCase(),
      all: process.argv.includes('--all'),
      dropSamples: process.argv.includes('--drop-samples'),
    });
    const apply = process.argv.includes('--apply');
    if (apply) {
      // Write a sibling temp file then rename, so a failed write never leaves wards.geojson half-written.
      const tmp = `${WARDS}.${process.pid}.tmp`;
      try { fs.writeFileSync(tmp, JSON.stringify(result.wards, null, 2) + '\n'); fs.renameSync(tmp, WARDS); }
      catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    }
    console.log(`${apply ? 'Wrote' : 'Dry run (add --apply to write)'}: ${result.promoted.length} new VERIFIED wards, ${result.updated.length} updated.`);
    if (result.droppedSamples.length) console.log(`Removed SAMPLE wards: ${result.droppedSamples.join(', ')}`);
    if (result.remainingSamples.length) console.log(`SAMPLE wards still present (production rejects them; add --drop-samples): ${result.remainingSamples.join(', ')}`);
  } catch (e: any) {
    console.error(`Ward promotion failed: ${e?.message ?? e}`);
    process.exitCode = 1;
  }
}
