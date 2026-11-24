import fs from 'fs';
import path from 'path';

// Turns a downloaded ward-boundary GeoJSON (e.g. OpenCity "GBA wards delimitation 2025") into UNVERIFIED
// candidates for human review. Output goes to authority-data/candidates/, which the seed loader never reads;
// a verifier copies checked wards into wards.geojson with VERIFIED status, their name and the verification date.

const CORPORATIONS: Record<string, string> = { central: 'lb-blr-central', north: 'lb-blr-north', south: 'lb-blr-south', east: 'lb-blr-east', west: 'lb-blr-west' };
// Rough Greater Bengaluru bounding box: catches projected (non lon/lat) files and swapped axes.
const BBOX = { minLng: 77.2, maxLng: 77.9, minLat: 12.7, maxLat: 13.3 };

export interface ImportOptions {
  sourceUrl: string;
  sourceDate: string;
  license: string;
  nameField?: string;
  numberField?: string;
  corporationField?: string;
  importedOn?: string;
}

export interface ImportReport {
  candidates: any[];
  skipped: { index: number; reason: string }[];
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const cleanText = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() && !/[\u0000-\u001f\u007f<>]/.test(String(v)) ? String(v).trim().slice(0, 120) : null;

function findField(props: Record<string, unknown>, explicit: string | undefined, pattern: RegExp) {
  if (explicit) return explicit in props ? explicit : undefined;
  return Object.keys(props).find(k => pattern.test(k));
}

function ringInBengaluru(ring: unknown): boolean {
  return Array.isArray(ring) && ring.length >= 4 &&
    Array.isArray(ring[0]) && Array.isArray(ring[ring.length - 1]) &&
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] && ring.every(p => Array.isArray(p) && p.length >= 2 &&
    typeof p[0] === 'number' && typeof p[1] === 'number' &&
    p[0] >= BBOX.minLng && p[0] <= BBOX.maxLng && p[1] >= BBOX.minLat && p[1] <= BBOX.maxLat);
}

export function buildWardCandidates(geojson: any, opts: ImportOptions): ImportReport {
  if (!/^https:\/\/\S+$/.test(opts.sourceUrl)) throw new Error('--source-url must be the https:// page the file was downloaded from');
  if (!isDate(opts.sourceDate)) throw new Error('--source-date must be YYYY-MM-DD');
  if (!opts.license.trim()) throw new Error('--license is required (copy it from the dataset page; "not stated" if none)');
  if (geojson?.type !== 'FeatureCollection' || !Array.isArray(geojson.features)) throw new Error('Input must be a GeoJSON FeatureCollection');

  const importedOn = opts.importedOn ?? new Date().toISOString().slice(0, 10);
  const candidates: any[] = [];
  const skipped: ImportReport['skipped'] = [];
  const seen = new Set<string>();

  geojson.features.forEach((feat: any, index: number) => {
    const props = feat?.properties && typeof feat.properties === 'object' ? feat.properties : {};
    let geometry = feat?.geometry;
    // A one-part MultiPolygon is the same shape as a Polygon; keep it simple.
    if (geometry?.type === 'MultiPolygon' && Array.isArray(geometry.coordinates) && geometry.coordinates.length === 1) {
      geometry = { type: 'Polygon', coordinates: geometry.coordinates[0] };
    }
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : null;
    // Keep only [lon, lat]: the Ward column is 2D, and KML often carries a height value.
    const flat = (rings: any) => Array.isArray(rings) ? rings.map((r: any) => Array.isArray(r) ? r.map((p: any) => Array.isArray(p) ? p.slice(0, 2) : p) : r) : rings;
    if (Array.isArray(polygons)) geometry = geometry.type === 'Polygon' ? { type: 'Polygon', coordinates: flat(geometry.coordinates) } : { type: 'MultiPolygon', coordinates: geometry.coordinates.map(flat) };
    if (!Array.isArray(polygons) || polygons.length === 0 || !polygons.every(p => Array.isArray(p) && p.length > 0)) {
      return skipped.push({ index, reason: `geometry ${geometry?.type ?? 'missing'} is not a polygon or multipolygon` });
    }
    if (!polygons.every(p => p.every(ringInBengaluru))) {
      return skipped.push({ index, reason: 'coordinates are not lon/lat inside Greater Bengaluru (check the file projection)' });
    }

    const nameKey = findField(props, opts.nameField, /^(ward_?name|name|wardname)$/i);
    const numberKey = findField(props, opts.numberField, /^(ward_?(no|num|number|id)|number|wardno)$/i);
    const corpKey = opts.corporationField ? findField(props, opts.corporationField, /$^/) : findField(props, undefined, /corp/i) ?? findField(props, undefined, /zone/i);
    const name = nameKey ? cleanText(props[nameKey]) : null;
    const numberRaw = numberKey ? Number(props[numberKey]) : NaN;
    const number = Number.isSafeInteger(numberRaw) && numberRaw > 0 ? numberRaw : null;
    if (!name || number === null) return skipped.push({ index, reason: 'missing ward name or positive ward number' });

    const corpText = corpKey ? String(props[corpKey] ?? '').toLowerCase() : '';
    const matches = Object.keys(CORPORATIONS).filter(c => new RegExp(`\\b${c}\\b`).test(corpText));
    const localBodyId = matches.length === 1 ? CORPORATIONS[matches[0]] : null;
    // Ward numbers restart per corporation, so an unassigned ward keeps its source position to stay unique.
    const id = localBodyId ? `cand-gba2025-${matches[0]}-${number}` : `cand-gba2025-unassigned-${number}-f${index}`;
    if (seen.has(id)) return skipped.push({ index, reason: `duplicate ward ${id}` });
    seen.add(id);

    candidates.push({
      type: 'Feature',
      properties: {
        ward_id: id,
        local_body_id: localBodyId,
        number,
        name,
        verification_status: 'UNVERIFIED',
        needs_manual_check: true,
        manual_check_notes: localBodyId ? 'Confirm boundary, name and number against the official GBA notification.' : 'City corporation not identified in the source file; assign it from the official GBA notification.',
        source: opts.sourceUrl,
        source_date: opts.sourceDate,
        source_license: opts.license.trim(),
        imported_on: importedOn,
        verified_by: null,
        verification_date: null,
      },
      geometry,
    });
  });

  candidates.sort((a, b) => a.properties.ward_id.localeCompare(b.properties.ward_id, 'en', { numeric: true }));
  return { candidates, skipped };
}

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

if (require.main === module) {
  try {
    const input = arg('input');
    if (!input) throw new Error('Usage: npm run import:ward-candidates -- --input <file.geojson> --source-url <https://...> --source-date YYYY-MM-DD --license "<licence>" [--name-field X] [--number-field Y] [--corporation-field Z]');
    const raw = fs.readFileSync(path.resolve(input), 'utf8');
    if (raw.length > 50 * 1024 * 1024) throw new Error('Input larger than 50 MB');
    const report = buildWardCandidates(JSON.parse(raw), {
      sourceUrl: arg('source-url') ?? '', sourceDate: arg('source-date') ?? '', license: arg('license') ?? '',
      nameField: arg('name-field'), numberField: arg('number-field'), corporationField: arg('corporation-field'),
    });
    const outDir = path.resolve(__dirname, '../../../authority-data/candidates');
    fs.mkdirSync(outDir, { recursive: true });
    const out = path.join(outDir, 'gba-wards-2025.geojson');
    fs.writeFileSync(out, JSON.stringify({ type: 'FeatureCollection', features: report.candidates }, null, 2) + '\n');
    const unassigned = report.candidates.filter(c => !c.properties.local_body_id).length;
    console.log(`Wrote ${report.candidates.length} UNVERIFIED ward candidates to ${out} (${unassigned} without a city corporation).`);
    if (report.skipped.length) console.log(`Skipped ${report.skipped.length}:`, report.skipped.slice(0, 20));
  } catch (e: any) {
    console.error(`Ward candidate import failed: ${e?.message ?? e}`);
    process.exitCode = 1;
  }
}
