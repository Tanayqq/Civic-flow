import fs from 'fs';
import path from 'path';
import { prisma } from './db';
import { runValidation, checkRecordErrors, isValidWardShape } from '../scripts/validate-seed-data';

const SEED_DIR = path.resolve(__dirname, '../../../authority-data');

export type SeedMode = 'dev' | 'prod' | 'staging';

const readSeed = (file: string): any => JSON.parse(fs.readFileSync(path.join(SEED_DIR, file), 'utf8'));

export interface VerifiedGeography { states: any[]; districts: any[]; apexBodies: any[]; localBodies: any[]; wards: any[]; skipped: string[] }

/**
 * Picks the ward lookup chain for a verified-only production load: VERIFIED wards whose corporation and GBA are VERIFIED,
 * plus the state/district rows those need to exist (kept at their own status; lookups only use VERIFIED rows). SAMPLE is never loaded.
 * Throws if a chosen VERIFIED record fails production checks.
 */
export function selectVerifiedGeography(seed: { states: any[]; districts: any[]; apexBodies: any[]; localBodies: any[]; wardFeatures: any[] }): VerifiedGeography {
  const skipped: string[] = [];
  const errors: string[] = [];
  const check = (file: string, record: any, idField: string) => errors.push(...checkRecordErrors(file, record, idField, true).map(e => `${file} ${record[idField]}: ${e}`));
  const byId = (rows: any[], key: string) => new Map(rows.map(r => [r[key], r]));
  const states = byId(seed.states, 'state_id'), districts = byId(seed.districts, 'district_id'), apex = byId(seed.apexBodies, 'apex_id');
  const notSample = (r: any) => r && r.verification_status !== 'SAMPLE';

  const localBodies = seed.localBodies.filter(l => {
    const a = apex.get(l.apex_id), d = districts.get(l.district_id);
    const ok = l.verification_status === 'VERIFIED' && a?.verification_status === 'VERIFIED' && notSample(d) && notSample(states.get(d?.state_id)) && notSample(states.get(a?.state_id));
    if (!ok) skipped.push(`local body ${l.local_body_id}`);
    return ok;
  });
  const lbIds = new Set(localBodies.map(l => l.local_body_id));
  const wards = seed.wardFeatures.filter(f => {
    const ok = f?.properties?.verification_status === 'VERIFIED' && lbIds.has(f.properties.local_body_id);
    if (!ok) skipped.push(`ward ${f?.properties?.ward_id}`);
    return ok;
  });
  const apexBodies = [...new Set(localBodies.map(l => l.apex_id))].map(id => apex.get(id));
  const districtRows = [...new Set(localBodies.map(l => l.district_id))].map(id => districts.get(id));
  const stateRows = [...new Set([...apexBodies, ...districtRows].map(r => r.state_id))].map(id => states.get(id));

  localBodies.forEach(l => check('local-bodies.json', l, 'local_body_id'));
  apexBodies.forEach(a => check('apex-bodies.json', a, 'apex_id'));
  wards.forEach(f => {
    check('wards.geojson', f.properties, 'ward_id');
    if (!isValidWardShape(f.geometry)) errors.push(`wards.geojson ${f.properties.ward_id}: geometry must be closed lon/lat rings of at least 4 positions`);
  });
  if (errors.length) throw new Error(`Verified records failed production checks:\n${errors.join('\n')}`);
  return { states: stateRows, districts: districtRows, apexBodies, localBodies, wards, skipped };
}

async function upsertWard(feat: any) {
  const props = feat.properties;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Ward" (ward_id, local_body_id, number, name, boundary, verification_status, source, source_date, verified_by, verification_date)
     VALUES ($1, $2, $3, $4, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($5), 4326)), $6, $7, $8, $9, $10)
     ON CONFLICT (ward_id) DO UPDATE SET
       local_body_id = EXCLUDED.local_body_id,
       number = EXCLUDED.number,
       name = EXCLUDED.name,
       boundary = EXCLUDED.boundary,
       verification_status = EXCLUDED.verification_status,
       source = EXCLUDED.source,
       source_date = EXCLUDED.source_date,
       verified_by = EXCLUDED.verified_by,
       verification_date = EXCLUDED.verification_date;`,
    props.ward_id,
    props.local_body_id,
    props.number,
    props.name,
    JSON.stringify(feat.geometry),
    props.verification_status || 'SAMPLE',
    props.source,
    props.source_date || '2026-09-30',
    props.verified_by,
    props.verification_date || null
  );
}

/** Production-safe load of verified wards only; never touches categories, authorities, channels, rules or service areas. */
export interface VerifiedRouting { authorities: any[]; departments: any[]; channels: any[]; rules: any[]; skipped: string[] }

/**
 * Picks who-to-file-with records for the verified-only load: VERIFIED authorities and departments, plus channels and
 * rules that pass production's evidence checks (active, reviewed identity/scope/ownership). Everything must hang off
 * records that are themselves loaded. A VERIFIED authority/department failing checks is a data error and throws;
 * a channel/rule failing checks is simply not ready yet and is skipped.
 */
export function selectVerifiedRouting(seed: { authorities: any[]; departments: any[]; channels: any[]; rules: any[] }, localBodyIds: Set<string>): VerifiedRouting {
  const skipped: string[] = [];
  const errors: string[] = [];
  const keep = <T>(rows: T[], file: string, idField: string, ok: (r: any) => boolean, strict: boolean) => rows.filter((r: any) => {
    const problems = checkRecordErrors(file, r, idField, true);
    if (strict && r.verification_status === 'VERIFIED' && problems.length) errors.push(...problems.map(p => `${file} ${r[idField]}: ${p}`));
    // Channels/rules are gated by their evidence statuses (in problems), not the legacy verification_status label.
    const take = (!strict || r.verification_status === 'VERIFIED') && problems.length === 0 && ok(r);
    if (!take) skipped.push(`${file.replace('.json', '')} ${r[idField]}`);
    return take;
  });
  const authorities = keep(seed.authorities, 'authorities.json', 'authority_id', a => !a.local_body_id || localBodyIds.has(a.local_body_id), true);
  const authIds = new Set(authorities.map(a => a.authority_id));
  const departments = keep(seed.departments, 'departments.json', 'department_id', d => authIds.has(d.authority_id), true);
  const deptIds = new Set(departments.map(d => d.department_id));
  const channels = keep(seed.channels, 'submission-channels.json', 'channel_id', c => authIds.has(c.authority_id), false);
  const rules = keep(seed.rules, 'routing-rules.json', 'rule_id', r => authIds.has(r.authority_id) && deptIds.has(r.department_id) &&
    (!r.local_body_id || localBodyIds.has(r.local_body_id)), false);
  if (errors.length) throw new Error(`Verified records failed production checks:\n${errors.join('\n')}`);
  return { authorities, departments, channels, rules, skipped };
}

export async function loadVerifiedGeography() {
  const picked = selectVerifiedGeography({
    states: readSeed('states.json'), districts: readSeed('districts.json'), apexBodies: readSeed('apex-bodies.json'),
    localBodies: readSeed('local-bodies.json'), wardFeatures: readSeed('wards.geojson').features,
  });
  const routing = selectVerifiedRouting({ authorities: readSeed('authorities.json'), departments: readSeed('departments.json'),
    channels: readSeed('submission-channels.json'), rules: readSeed('routing-rules.json') }, new Set(picked.localBodies.map(l => l.local_body_id)));
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS postgis;`);
  for (const s of picked.states) await prisma.state.upsert({ where: { state_id: s.state_id }, update: s, create: s });
  for (const d of picked.districts) await prisma.district.upsert({ where: { district_id: d.district_id }, update: d, create: d });
  for (const a of picked.apexBodies) await prisma.apexBody.upsert({ where: { apex_id: a.apex_id }, update: a, create: a });
  for (const l of picked.localBodies) await prisma.localBody.upsert({ where: { local_body_id: l.local_body_id }, update: l, create: l });
  for (const w of picked.wards) await upsertWard(w);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS ward_boundary_gist_idx ON "Ward" USING GIST (boundary);`);
  for (const a of routing.authorities) await prisma.authority.upsert({ where: { authority_id: a.authority_id }, update: a, create: a });
  for (const d of routing.departments) await prisma.department.upsert({ where: { department_id: d.department_id }, update: d, create: d });
  for (const c of routing.channels) await prisma.submissionChannel.upsert({ where: { channel_id: c.channel_id }, update: c, create: c });
  for (const r of routing.rules) await prisma.routingRule.upsert({ where: { rule_id: r.rule_id }, update: r, create: r });
  console.log(`Loaded ${picked.wards.length} VERIFIED wards, ${picked.localBodies.length} local bodies, ${picked.apexBodies.length} apex bodies, ` +
    `${picked.districts.length} districts and ${picked.states.length} states (parents keep their own status).`);
  console.log(`Loaded ${routing.authorities.length} authorities, ${routing.departments.length} departments, ${routing.channels.length} channels and ${routing.rules.length} routing rules that pass production evidence checks.`);
  if (picked.skipped.length) console.log(`Skipped (not VERIFIED or parent not VERIFIED): ${picked.skipped.join(', ')}`);
  if (routing.skipped.length) console.log(`Skipped routing records (not verified or not ready): ${routing.skipped.join(', ')}`);
  return { ...picked, routing };
}

export async function loadSeedData(modeParam?: SeedMode) {
  const isProdArg = process.argv.includes('--prod');
  const isStagingArg = process.argv.includes('--staging');

  let mode: SeedMode = modeParam || (isProdArg ? 'prod' : isStagingArg ? 'staging' : (process.env.NODE_ENV === 'production' ? 'prod' : 'dev'));

  if (mode === 'staging') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Refusing to run seed:staging in NODE_ENV=production. Staging seeds with non-verified records are strictly forbidden in production.'
      );
    }
    const isStagingFlagSet = process.env.STAGING === 'true' || isStagingArg;
    if (!isStagingFlagSet) {
      throw new Error('Refusing to run seed:staging without STAGING=true environment variable or --staging flag.');
    }
    console.log('--- Starting CivicFlow Authority Data Seed Loader (STAGING - UNVERIFIED and SAMPLE records permitted) ---');
  } else if (mode === 'prod') {
    console.log('--- Starting CivicFlow Authority Data Seed Loader (PRODUCTION - strict guard active) ---');
    console.log('Channels/rules require active=true and reviewed identity/scope/ownership statuses; legacy UNVERIFIED does not gate them. SAMPLE records remain forbidden.');
  } else {
    console.log('--- Starting CivicFlow Authority Data Seed Loader (DEVELOPMENT) ---');
  }

  // Step 1: Production rejects SAMPLE and unreviewed evidence; non-channel/rule records also require legacy verification.
  const isStrictProduction = mode === 'prod';
  const isValid = runValidation(isStrictProduction);
  if (!isValid) {
    throw new Error(
      'Seed validation failed. Production requires active, reviewed channel/rule evidence, verified other record types, and no SAMPLE data. Aborting database seed.'
    );
  }

  // Step 2: Ensure PostGIS extension exists
  await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS postgis;`);

  // Step 3: Load states
  const states: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'states.json'), 'utf8'));
  for (const s of states) {
    await prisma.state.upsert({
      where: { state_id: s.state_id },
      update: s,
      create: s,
    });
  }
  console.log(`Loaded ${states.length} states.`);

  // Step 4: Load districts
  const districts: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'districts.json'), 'utf8'));
  for (const d of districts) {
    await prisma.district.upsert({
      where: { district_id: d.district_id },
      update: d,
      create: d,
    });
  }
  console.log(`Loaded ${districts.length} districts.`);

  // Step 5: Load apex bodies
  const apexBodies: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'apex-bodies.json'), 'utf8'));
  for (const a of apexBodies) {
    await prisma.apexBody.upsert({
      where: { apex_id: a.apex_id },
      update: a,
      create: a,
    });
  }
  console.log(`Loaded ${apexBodies.length} apex bodies.`);

  // Step 6: Load local bodies
  const localBodies: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'local-bodies.json'), 'utf8'));
  for (const l of localBodies) {
    await prisma.localBody.upsert({
      where: { local_body_id: l.local_body_id },
      update: l,
      create: l,
    });
  }
  console.log(`Loaded ${localBodies.length} local bodies.`);

  // Step 7: Load issue categories
  const categories: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'issue-categories.json'), 'utf8'));
  for (const c of categories) {
    await prisma.issueCategory.upsert({
      where: { category_id: c.category_id },
      update: c,
      create: c,
    });
  }
  console.log(`Loaded ${categories.length} issue categories.`);

  // Step 8: Load authorities (local_body_id nullable)
  const authorities: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'authorities.json'), 'utf8'));
  for (const a of authorities) {
    await prisma.authority.upsert({
      where: { authority_id: a.authority_id },
      update: a,
      create: a,
    });
  }
  console.log(`Loaded ${authorities.length} authorities.`);

  // Step 9: Load departments
  const departments: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'departments.json'), 'utf8'));
  for (const d of departments) {
    await prisma.department.upsert({
      where: { department_id: d.department_id },
      update: d,
      create: d,
    });
  }
  console.log(`Loaded ${departments.length} departments.`);

  // Step 10: Load submission channels
  const channels: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'submission-channels.json'), 'utf8'));
  for (const ch of channels) {
    await prisma.submissionChannel.upsert({
      where: { channel_id: ch.channel_id },
      update: ch,
      create: ch,
    });
  }
  console.log(`Loaded ${channels.length} submission channels.`);

  // Step 11: Load routing rules
  const rules: any[] = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'routing-rules.json'), 'utf8'));
  for (const r of rules) {
    await prisma.routingRule.upsert({
      where: { rule_id: r.rule_id },
      update: r,
      create: r,
    });
  }
  console.log(`Loaded ${rules.length} routing rules.`);

  // Step 12: Load wards GeoJSON into PostGIS
  const wardsGeo: any = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'wards.geojson'), 'utf8'));
  for (const feat of wardsGeo.features) await upsertWard(feat);
  console.log(`Loaded ${wardsGeo.features.length} wards with PostGIS geometry.`);

  // Step 13: Load service areas GeoJSON into PostGIS
  const saGeo: any = JSON.parse(fs.readFileSync(path.join(SEED_DIR, 'service-areas.geojson'), 'utf8'));
  for (const feat of saGeo.features) {
    const props = feat.properties;
    const geomJson = JSON.stringify(feat.geometry);
    const issueTypesJson = JSON.stringify(props.issue_types);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "ServiceArea" (service_area_id, authority_id, name, geometry, issue_types, verification_status, source, verification_date, verified_by)
       VALUES ($1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), $5::jsonb, $6, $7, $8, $9)
       ON CONFLICT (service_area_id) DO UPDATE SET
         authority_id = EXCLUDED.authority_id,
         name = EXCLUDED.name,
         geometry = EXCLUDED.geometry,
         issue_types = EXCLUDED.issue_types,
         verification_status = EXCLUDED.verification_status,
         source = EXCLUDED.source,
         verification_date = EXCLUDED.verification_date,
         verified_by = EXCLUDED.verified_by;`,
      props.service_area_id,
      props.authority_id,
      props.name,
      geomJson,
      issueTypesJson,
      props.verification_status || 'SAMPLE',
      props.source,
      props.verification_date || '2026-09-30',
      props.verified_by
    );
  }
  console.log(`Loaded ${saGeo.features.length} service areas with PostGIS geometry.`);

  // Step 14: Ensure Spatial GiST indexes
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS ward_boundary_gist_idx ON "Ward" USING GIST (boundary);`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS service_area_geometry_gist_idx ON "ServiceArea" USING GIST (geometry);`);
  console.log('Spatial GiST indexes verified on Ward and ServiceArea.');

  console.log('--- All Seed Data Loaded Successfully into PostgreSQL/PostGIS ---');
}

if (require.main === module) {
  (process.argv.includes('--verified') ? loadVerifiedGeography() : loadSeedData())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal seed loader error:', err);
      process.exit(1);
    });
}
