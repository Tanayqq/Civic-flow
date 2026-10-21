> **SUPERSEDED — historical snapshot only.** Do not use its reviewer, date, record counts or activation wording as current evidence. See docs/36_MIGRATION_DATA_AND_RAILMADAD_AUDIT.md and authority-data/railway-intake-catalog.json.

Current RailMadad data and reviewer state supersede this historical phase snapshot: see 36_MIGRATION_DATA_AND_RAILMADAD_AUDIT.md.

# Evidence model follow-up audit — 2026-10-21

Local only. No Neon connection, production import, commit, push or deployment.

## Fixes

Personal-name validation now matches reserved whole words, rather than substrings. Unicode letters/marks, apostrophes (straight and curly), dots, hyphens and spaces are supported. The specified reserved words and TODO prefixes remain rejected. This is a format guard, not proof of human identity.

Production channel/rule validation uses active=true and the three reviewed evidence statuses. Legacy UNVERIFIED does not block these records. SAMPLE remains forbidden regardless of review completeness. Other record types retain their legacy verification requirements. The pasted request to let SAMPLE pass contradicted the explicit production SAMPLE prohibition; the prohibition is preserved. seed:prod now prints this distinction.

Added tests for legitimate names, reserved words, identity dependencies, conflicting scope, production legacy UNVERIFIED, inactive records and SAMPLE rejection. No seed review values changed. Five inactive channels and five inactive rules remain; this audit does not authorize activating them or establish category acceptance. Exact requested review values are printed in 35_RAILMADAD_REVIEW_FIELDS.json. Their retained personal reviewer is [withdrawn reviewer]; it records only the previously confirmed page/labels observation, not ownership, category scope or identity approval under the new model.

## Migration inventory

- 20260929000000_enable_postgis
- 20260930000000_init_postgis
- 20261003000000_make_official_website_nullable
- 20261016000000_seed_pilot_categories
- 20261019000000_routing_answers_and_evidence
- 20261019001000_ward_review_date
- 20261019002000_verified_station_intake
- 20261020000000_assisted_handoff
- 20261021000000_channel_evidence_model

Prior localhost reconciliation marked these four existing structures applied after inspecting their columns/tables:

```powershell
npx prisma migrate resolve --applied 20261019000000_routing_answers_and_evidence
npx prisma migrate resolve --applied 20261019001000_ward_review_date
npx prisma migrate resolve --applied 20261019002000_verified_station_intake
npx prisma migrate resolve --applied 20261020000000_assisted_handoff
npx prisma migrate deploy
```

The first prior deploy had applied the pilot category migration, then failed on already-existing routing_questions. No old migration file was edited. Those prior history adjustments are not the proof of migration correctness; the fresh audit below is.

## Fresh empty local database proof

Created civicflow_migration_audit_20261021 inside the existing localhost PostGIS container. Session-only DATABASE_URL and DIRECT_URL were derived from localhost development configuration, changing only the database name; a hostname guard rejected non-local hosts. No strings were saved or printed.

```powershell
$auditUser = docker exec civicflow_postgres printenv POSTGRES_USER
docker exec civicflow_postgres createdb -U $auditUser civicflow_migration_audit_20261021
# Session DATABASE_URL/DIRECT_URL target the new empty localhost audit database.
npx prisma migrate deploy
npx prisma migrate diff --from-url $env:DIRECT_URL --to-schema-datamodel prisma/schema.prisma --exit-code
```

All nine migrations applied in order with no history repair. Initial diff identified two GiST indexes created by the original SQL migration but absent from schema.prisma. Declared those existing named indexes on Ward.boundary and ServiceArea.geometry in schema.prisma; Prisma validate passed, and the repeated drift check returned **No difference detected**, exit 0. This is schema metadata alignment with existing SQL, not a database change; no new SQL migration was needed and no applied migration was edited. The isolated audit database remains local for inspection.

## Verification

Backend: 301 tests across 24 suites passed; TypeScript build passed. Frontend: 160 tests across 13 suites passed; production build passed with the existing bundle-size warning. No production seed command was run because it is a mutation; its message was inspected in source. Production validation is exercised by tests.

Deployment remains deliberately blocked until the reviewed migration rollout is separately authorized and completed before code reaches Render. This audit does not assess current Neon migration history or authorize the suggested Neon branch/production steps.
