# Antigravity Prompt Pack

How to use: put AGENTS.md at the repo root and the plan in /docs. Paste ONE prompt at a time. Review the diff and tests before moving on.

## Global preamble (paste at the start of each session)
"Read AGENTS.md and docs/. Work only on the phase below. Do not build ahead. Do not invent authority data. Write tests. When done, list what was built, how to run it, test results, and any open questions."

## Phase 1
"Set up the CivicFlow monorepo per docs/11: React+TS frontend, Node+Express+TS backend, PostgreSQL+PostGIS via docker-compose, migrations for docs/12 entities, a seed loader reading /authority-data (use a few clearly-marked SAMPLE records), email/Google auth, design tokens, i18n (en, kn) and empty screens with mock data. Acceptance: docs/14 Phase 1."

## Phase 2
"Implement evidence capture per docs/05: in-app camera photo + 2-second clip, GPS with accuracy, map-pin fallback, permission-denied fallback flagged 'not live-captured', client compression, resumable upload, server-side validation and SHA-256 hash, private storage behind a StorageProvider. Add unit + integration tests. Acceptance: docs/14 Phase 2."

## Phase 3
"Implement routing per docs/04 using PostGIS point-in-polygon on seed data: corporation/ward, ServiceAreas, explanation text, MANUAL_CHECK. Endpoint GET /api/authorities/resolve. Table-driven tests including boundary and out-of-city points."

## Phase 4
"Implement AiProvider interface and classification per docs/06 with schema-validated output, thresholds, Other/unclear, EN/KN description. Add an evaluation script that reads a labelled folder of images and prints accuracy/confusion matrix. Use a mock provider for tests."

## Phase 5
"Implement complaint builder and assisted-filing per docs/07: package, CivicFlow ID, duplicate check, ManualHandoffAdapter and MockAdapter behind the AuthorityAdapter interface, handoff screen, states READY_TO_FILE and FILED_BY_CITIZEN, reference entry, idempotent endpoints, SubmissionAttempt. Never emit SUBMITTED in assisted mode; add a test that enforces it."

## Phase 6–8
"Complete all screens (docs/10) with Kannada and accessibility checks" / "Implement honest timeline, reminders and escalation guidance per docs/08; add a test that unverified statuses cannot render" / "Security, privacy (DPDP consent, delete-my-data, retention), rate limits, backups, monitoring and Playwright E2E per docs/13 and 14."

## Phase 9 (only if permission granted)
"Add OfficialApiAdapter against the sandbox described in docs/00 findings. Do not call production. Keep ManualHandoffAdapter as fallback."

## Phase 1 addendum (scaling)
"Also apply the scaling refactor in docs/21: LocalBody with type enum, data-driven categories/routing rules/handoff instructions/region codes, and a seed validation script."
