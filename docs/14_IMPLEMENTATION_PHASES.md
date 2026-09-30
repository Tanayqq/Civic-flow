# Implementation Phases (tests inside every phase)

## Phase 0 — Pilot research (you, in parallel with Phase 1)
Send GBA outreach; fill 00_PHASE0 findings; obtain boundary data; verify channels. Rule: no reply in ~21 days → assisted filing.
Done when: findings file complete; authority seed data has sources.

## Phase 1 — Foundation + skeleton
Repo, env, CI, DB schema + migrations (use LocalBody and data-driven regions/categories per 21), seed loader (with sample Bengaluru data), auth, design tokens, i18n, empty screens with mock data.
Accept: app runs; user can register/login; seed loads; tests pass.

## Phase 2 — Evidence
Camera, 2-second capture, GPS/accuracy/map-pin fallback, timestamps, upload with retry, server hash, storage.
Accept: capture works on Android Chrome + iOS Safari; permission-denied path works; hash verified server-side; bad files rejected.

## Phase 3 — GIS + routing
Point-in-polygon, corporation/ward, service areas, routing explanation, MANUAL_CHECK.
Accept: table-driven tests pass for known coordinates and edge cases.

## Phase 4 — AI
Provider interface, classification, thresholds, Other/unclear, description in EN/KN, citizen review.
Accept: meets accuracy thresholds on the test set; overrides work; schema-validated output.

## Phase 5 — Complaint builder + assisted filing
Package, CivicFlow ID, duplicates check, handoff screen, states READY_TO_FILE/FILED_BY_CITIZEN, reference entry.
Accept: end-to-end capture→handoff works with MockAdapter and ManualHandoffAdapter.

## Phase 6 — UI completion
All screens, Kannada, accessibility, mobile polish.
Accept: accessibility checks pass; works on slow network throttling.

## Phase 7 — Status transparency
Honest timeline, reminders, escalation guidance, citizen-reported fixed/still-there.
Accept: no unverified status can appear (test).

## Phase 8 — Hardening
Security tests, privacy review, load test, backup/restore, monitoring, full E2E.

## Phase 9 — Optional integration
Only if permission/API obtained: Email/OfficialApi adapter in sandbox → limited rollout.

## Phase 10 — Expansion
More corporations/cities → more issue categories → authority portal.
