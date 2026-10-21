> Subsequent update: Docker recovery and the full successful backend rerun are recorded in docs/38_PUBLIC_CATEGORIES_AND_LOCAL_TESTS.md (302 backend tests, 160 frontend tests). The blocked status below describes the earlier attempt.

# Pre-commit local checks — 2026-10-21

## Categories: observed code behavior, no live database query

GET /api/categories is mounted through issueRouter in backend/src/app.ts. backend/src/modules/issue/issue.controller.ts calls issueCategory.findMany with where={active:true}, ordered by name_en, and returns the complete rows. There is no NODE_ENV or verification_status filter. Therefore the five active UNVERIFIED taxonomy rows inserted by migration 20261016000000 would be served in production, including their source/verified_by TODO fields. This is static code inspection, not a claim about current production rows or migration history.

Proposal only: distinguish product vocabulary from authority evidence. Label the UI list "CivicFlow issue categories". A future source_type=INTERNAL_TAXONOMY plus an explicit owner_approval_status (initially pending), approved_by and approved_at would describe its provenance honestly. Permit active owner-approved internal taxonomy through the category validator independently of authority verification; continue rejecting SAMPLE and pending approvals in production seed data. Replace TODO provenance only when an actual owner approval is recorded. Do not mark categories authority-VERIFIED merely to satisfy a validator. No schema, taxonomy, migration or API behavior change was implemented here.

## Superseded material

Added explicit SUPERSEDED banners to docs/34_CHANNEL_EVIDENCE_MODEL.md and docs/35_CHANNEL_EVIDENCE_FOLLOWUP.md. docs/35_RAILMADAD_REVIEW_FIELDS.json is now a valid JSON wrapper with status=SUPERSEDED, a warning that the reviewer/date claims are withdrawn, and the historical records preserved under historical_records. Its current replacement is docs/36_RAILMADAD_CURRENT_REVIEW_FIELDS.json. Searched backend/src and frontend/src: no loader, validator or runtime code references these three superseded files. The current catalog and docs/36 govern the inactive/unreviewed state; old personal-name values are historical only, not importable evidence.

## Private recordings

Recursive inventory excluding node_modules found no mp4/mov/mkv file inside the project. git ls-files filtered for those extensions printed nothing. The supplied recording remains outside the repository in its original ScreenSketch folder; no recording was opened, copied or moved here. Added final *.mp4, *.mov and *.mkv ignore rules after the existing fixture exception. git check-ignore confirmed all three extensions and a nested fixtures/private-recording.mp4 are ignored. This checks current tracked files, not all historical Git objects or the recording's personal content.

## Boundaries

No Neon access, production migration/status query, import, commit, push or deployment. The user separately authorized the full backend suite to create/delete test records on localhost only; both DATABASE_URL and DIRECT_URL effective hosts were checked as localhost/127.0.0.1 before running. No database strings were printed or written. Frontend tests require no database. Production pending migration count remains unverified; no paid plan action was taken. RailMadad remains inactive and unreviewed; identity-only attestation still requires the citizen's review details.
## Verification results

Frontend full suite: 160 tests passed across 13 files. Initial full backend run was attempted against guarded localhost only: the database-dependent cases could not connect because Docker/PostgreSQL was down; it also identified a stale error-message assertion left over from the previous production-guard wording correction. Updated that assertion to the accurate new message; focused seed-validation and evidence-model suites then passed all 69 tests. Docker Desktop was launched for the authorized local tests, but the Linux-engine API remained unavailable after a readiness retry. Full backend acceptance is BLOCKED by the local environment; do not treat prior 301-pass results as this run's result. Restore the local Docker/PostgreSQL environment before rerunning npm test in backend. No Neon fallback was used.
