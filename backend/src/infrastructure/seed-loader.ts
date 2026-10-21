import fs from 'fs';
import path from 'path';
import { prisma } from './db';
import { runValidation } from '../scripts/validate-seed-data';

const SEED_DIR = path.resolve(__dirname, '../../../authority-data');

export type SeedMode = 'dev' | 'prod' | 'staging';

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
  for (const feat of wardsGeo.features) {
    const props = feat.properties;
    const geomJson = JSON.stringify(feat.geometry);

    await prisma.$executeRawUnsafe(
      `INSERT INTO "Ward" (ward_id, local_body_id, number, name, boundary, verification_status, source, source_date, verified_by, verification_date)
       VALUES ($1, $2, $3, $4, ST_SetSRID(ST_GeomFromGeoJSON($5), 4326), $6, $7, $8, $9, $10)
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
      geomJson,
      props.verification_status || 'SAMPLE',
      props.source,
      props.source_date || '2026-09-30',
      props.verified_by,
      props.verification_date || null
    );
  }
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
  loadSeedData()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal seed loader error:', err);
      process.exit(1);
    });
}
