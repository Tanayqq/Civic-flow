> Current channel review state is superseded by docs/40_RAILMADAD_IDENTITY_LOCAL.md. Migration SQL findings below remain unchanged.

# Migration data and RailMadad audit — 2026-10-21

## Exact requested migration scan output

```text
20261016000000_seed_pilot_categories:3  INSERT INTO "IssueCategory" ("category_id", "code", "name_en", "name_kn", "description_en", "description_kn", "icon", "active", "regional_availability", "verification_status", "source", "verification_date", "verified_by")
```

All nine SQL files were checked. This is the only INSERT/UPDATE/DELETE statement. The remaining UPDATE/DELETE keyword hits are foreign-key actions, not row-writing statements. There are no COPY operations, procedural DO blocks, dynamic EXECUTE statements or stored-procedure calls in these migrations.

The INSERT contains five application taxonomy rows: garbage_dumping, pothole_road_damage, water_leakage_sewage, streetlight_fault, open_manhole. Each is active=true, regional_availability=[BLR], verification_status=UNVERIFIED, verification_date=2026-09-30 and verified_by="TODO: human verifier". Sources are explicitly TODO, with previously cited classification sources retained as unverified historical text. There is no personal reviewer name and no VERIFIED status. The migration inserts no authority, station, submission-channel, service-area or intake/routing-rule record and contains no RailMadad reference. ON CONFLICT DO NOTHING preserves existing rows.

Important: migrate deploy does bypass the seed validator for these five rows. They are application categories, not verified authority records; nevertheless their insertion must be explicitly included in any future production rollout review. No applied migration was edited in this audit. The full SQL is backend/prisma/migrations/20261016000000_seed_pilot_categories/migration.sql. The misleadingly named verified_station_intake migration only creates tables/indexes/foreign keys and adds complaint columns; it seeds no stations or rules.

## Current RailMadad record

Consolidated five inactive channels into one chan-railmadad-station-entry with the same existing homepage URL, supported_issue_types listing the five CivicFlow screens and exact_category_label=null. This list is directory placement, not an acceptance claim. Removed the five inactive category scope rules; there are now zero intake rules and zero stations in the catalog. No database import or record deletion was performed; this is a source-file change only.

The citizen confirmed yesterday (2026-10-20) as their visit date. Reading docs/33 and completing the evidence-model review remain unconfirmed. Therefore reviewer=null, date_checked=null, all three statuses=UNVERIFIED, active=false, page_loaded_ok=false and official_url_checked=null. Legacy verified_by is "TODO: pending human evidence review". evidence_ref is the actual supplied recording filename 20261020-1949-56.9609086.mp4, whose existence was checked locally. This is supporting material awaiting review, not an attestation; docs/33 no longer asserts a completed personal review. The unverified authority stub also no longer names a personal reviewer.

Historical docs/34 and docs/35 describe earlier snapshots; this document and the current catalog supersede their ten-record/reviewer-retained status. No other research notes are runtime verification records.

## Rollout hold

No Neon connection, production migration/import, commit, push or deployment occurred. Current production migration history has not been checked in this phase; the claim that exactly six are pending must be verified read-only before rollout. The previously tested local fresh database is not a production backup.

The suggested rollout steps conflict: step 2 deletes the branch while step 3 asks to keep it as backup. A child branch modified by trial migrations is a rehearsal environment, not an untouched pre-migration snapshot. Any separately authorized rollout needs a retained pre-change recovery point, a separate rehearsal branch if available within the free plan, production migrations before Render code deployment, and recovery retention until checks pass. No plan purchase is authorized.
