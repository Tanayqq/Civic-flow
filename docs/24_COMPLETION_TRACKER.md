# 24_COMPLETION_TRACKER.md — CivicFlow Preparation & Handoff Completion Tracker

## Channel evidence model — local work, 2026-10-21

H5 is now implemented locally and supersedes the earlier no-H5 phase note below. Separate identity, scope and ownership gates pass 269 backend and 160 frontend tests; both builds pass. RailMadad remains inactive with identity UNVERIFIED. No production import, deployment, commit or push. See docs/34_CHANNEL_EVIDENCE_MODEL.md for validation and local migration history details.

## Assisted-filing implementation — local work, 2026-10-20

Plan 24 is implemented against the existing resolution types, adapters, authentication and evidence flow; no v3/H5 model is required. Backend packages reload from server data, verified channel choice is explicit, opening attempts remain distinct from citizen filing, and saved reports link to assisted filing. New nullable channel evidence/instruction/limit fields and opt-in in-app reminder dates use one NEW migration. Existing data is not promoted to VERIFIED. Local tests/review are recorded in docs/32_ASSISTED_FILING_LOCAL.md. Real channel activation and Android/iPhone checks remain external acceptance gates. No commit, push, deployment or production migration in this implementation batch.


## Railway intake phase 2 (2026-10-19)

- REQ-ROUT-INTAKE-01 implemented locally: separate scope-matched official-intake route, nonexpired
  reviewed station lookup, persisted citizen station confirmation and ownership-honest handoff.
- REQ-RAIL-DATA-01 BLOCKED_EXTERNAL: no reviewed national station directory/rules activated.
  Candidate organization/channel remain UNVERIFIED and inactive; no categories inferred.
- REQ-DRAFT-RECONFIRM-01 NOT_STARTED: safe editing/reconfirmation for older photo-complete drafts
  is required before broad rollout. Existing recovery only handles interrupted photo saves.
- New migration and data importer are uncommitted; production untouched. See `31_NATIONAL_STATION_INTAKE.md`.

## Routing phase 1 implementation (2026-10-19)

- REQ-ROUT-CONTRACT-01 implemented locally: explicit resolution types, evidence, bilingual explanations,
  typed manual checking for incomplete provenance and no AI routing dependency.
- REQ-ROUT-ANSWERS-01 implemented locally: database questions, validated bilingual citizen snapshots,
  context invalidation, draft recovery and preparation-time revalidation. New additive migration only.
- REQ-ROUT-INTAKE-01 NOT_STARTED at runtime: intake type/UI are supported, but no intake rule or
  preparation path is enabled. National railway identification and verified intake scope are next.
- Production source approval, migration reconciliation, deployment and routing accuracy measurement
  remain unverified. See `30_ROUTING_CONTRACT_AND_ANSWERS.md`; older status rows below are historical.

## 2026-10-19 routing source phase (latest routing scope)

- REQ-ROUT-SOURCE-01 VERIFIED_LOCAL: source registry, explicit evidence limitations, five-category
  audits and max-two bilingual question definitions. Validator rejects runtime activation,
  missing references, index-only verification and AI/Codex self-verification.
- REQ-ROUT-02 revised target: CONFIRMED_AUTHORITY / OFFICIAL_INTAKE_CHANNEL /
  NEEDS_MANUAL_CHECK with reason codes for clarification, conflict and lookup failure.
  The older five-outcome description below is superseded, not implemented by this phase.
- Runtime routing/persistence/UI changes NOT_STARTED for the revised contract. Nationwide
  railway intake is the first scope, Bengaluru non-railway next, then Karnataka and other states.
- Runtime activation BLOCKED_EXTERNAL: named human source verification and issue/geographic
  acceptance evidence. No sample polygons or unverified records were promoted.
- Details and source access failures: `29_ROUTING_SOURCE_AUDIT.md`.

## System Status Vocabulary
- `NOT_STARTED`: Requirement specified but implementation not yet begun.
- `IN_PROGRESS`: Actively under development or refactoring in the current phase.
- `BLOCKED_EXTERNAL`: Blocked on official government response, human verification, or legal clearance.
- `READY_FOR_REVIEW`: Implemented and tested locally; awaiting review.
- `VERIFIED_LOCAL`: Validated with passing local unit, integration, and build tests.
- `VERIFIED_DEPLOYED`: Validated in production/staging environment on real mobile devices (never implied by local tests).

---

## 1. Traceable Requirements Matrix

| ID | Requirement | Acceptance Criterion | Affected Flow / Files | Status | Evidence / Test | Remaining Dependency | Next Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **REQ-AUTH-01** | Account Registration & Password Security | Unicode length ≥ 15, 72-byte limit handled without silent truncation, common password blocklist, unverified phone flag. | `frontend/.../RegisterView.tsx`, `backend/.../auth.controller.ts` | `VERIFIED_LOCAL` | `auth.test.ts`, `screens.test.tsx` | None | Maintain compatibility |
| **REQ-AUTH-02** | Email Ownership Verification | Citizen email must be verified via confirmation token / magic link before filing. | `backend/.../auth.controller.ts`, `schema.prisma` | `NOT_STARTED` | Pending test | Outbound email service provider | Add verification token & flow |
| **REQ-AUTH-03** | Phone Number SMS OTP | Phone numbers verified via SMS OTP before use in official contact handoff. | `backend/.../phone-validator.ts` | `NOT_STARTED` | Pending test | DLT-registered SMS gateway | Implement when SMS gateway approved |
| **REQ-LOC-01** | Gallery vs Live GPS Integrity | Gallery uploads distinguish device location from issue location; issue pin must be explicitly confirmed. GPS watcher callbacks cannot repopulate gallery uploads. | `frontend/.../CaptureView.tsx`, `MapPinPicker.tsx`, `ReviewView.tsx` | `VERIFIED_LOCAL` | `screens.test.tsx` | None | Phase 2 gallery location disambiguation verified |
| **REQ-LOC-02** | Map Pin Center vs Selection | Opening map must not select default center (12.9716, 77.5946) as issue pin; unknown coords remain unknown until explicitly placed. | `frontend/.../MapPinPicker.tsx` | `VERIFIED_LOCAL` | `screens.test.tsx` | None | Explicit user click/drag required to emit coordinates |
| **REQ-LOC-03** | GPS Non-Overwrite & Stale Fixes | Late GPS fixes or watcher updates must never overwrite a citizen-confirmed map pin or unconfirmed gallery upload. | `frontend/.../CaptureView.tsx` | `VERIFIED_LOCAL` | `screens.test.tsx` | None | Synchronized `locationSourceRef` & `isLiveCapturedRef` guards active |
| **REQ-LOC-04** | Location Persistence End-to-End | Confirmed coords, location source, and citizen address carry through API, database, and handoff package. | `ReviewView.tsx`, `complaint.controller.ts` | `IN_PROGRESS` | `complaint.test.ts` | None | Ensure `location_address` and `locationSource` saved in all flows |
| **REQ-LOC-05** | Optional Geoapify Reverse Geocoding | Reverse geocoding explicitly triggered, approximate, bounded cache, non-overwriting, isolated from jurisdiction. | `location.provider.ts`, `ReviewView.tsx` | `VERIFIED_LOCAL` | `geocoding.test.ts` | Backend API key | Deployed key verification |
| **REQ-NAV-01** | Official Google Maps Navigation | "View on map" and "Get directions" use official Google Maps URLs from validated coords, explaining external sharing. | `frontend/.../HandoffView.tsx`, `ComplaintDetailView.tsx` | `NOT_STARTED` | Pending test | None | Add official maps URLs without API key |
| **REQ-ROUT-01** | Evidence-Backed Authority Routing | Routing based on issue location + category + asset/premises ownership + verified coverage + official channel. | `authority.controller.ts`, `ReviewView.tsx` | `IN_PROGRESS` | `authority.test.ts` | Verified dataset | Add premises ownership check (Railway vs Municipal) |
| **REQ-ROUT-02** | Explicit Routing Outcomes | Explicitly return `VERIFIED_MATCH`, `NEEDS_CLARIFICATION`, `MULTIPLE_POSSIBLE`, `NO_VERIFIED_MATCH`, `LOOKUP_FAILED`. | `authority.controller.ts`, `ReviewView.tsx` | `IN_PROGRESS` | `authority.test.ts` | None | Refactor resolve response schema |
| **REQ-ROUT-03** | Real Verified Routing Dataset | Primary source records for Yeshwantpur Railway Station (SWR/RailMadad) and Municipal Pilot (Central Corp/BWSSB/BESCOM). All unverified records marked UNVERIFIED. | `authority-data/` | `IN_PROGRESS` | `seed-validation.test.ts` | Official gazette/charter links | Add verified premises & routing records |
| **REQ-DRAFT-01** | Draft vs Verified Handoff Separation | Unverified routing permits saving/downloading "Draft—authority needs verification"; must NOT label READY_TO_FILE. [RELEASE BLOCKER: DEF-HANDOFF-01] | `complaint.controller.ts`, `HandoffView.tsx` | `IN_PROGRESS` | `complaint.test.ts` | None | Refactor prepareHandoff state guards |
| **REQ-DRAFT-02** | Draft Invalidation & AI Order Guard | Category, description, language, or location changes invalidate generated drafts; out-of-order AI responses discarded. | `frontend/.../ReviewView.tsx` | `IN_PROGRESS` | `screens.test.tsx` | None | Add active request refs & invalidation triggers |
| **REQ-EVID-01** | End-to-End Evidence Persistence | Real processed photo uploaded to `/api/evidence`, verified with magic bytes and server SHA-256, linked to complaint. [RELEASE BLOCKER: DEF-EVID-01] | `ReviewView.tsx`, `evidence.controller.ts` | `IN_PROGRESS` | `evidence-complete.test.ts` | None | Wire frontend preparation to execute evidence init/upload/complete |
| **REQ-EVID-02** | Idempotent Preparation & Retry Recovery | Duplicate clicks, retries, and refreshes do not orphan uploads or create duplicate complaints. | `complaint.controller.ts`, `ReviewView.tsx` | `IN_PROGRESS` | `complaint.test.ts` | None | Store complaintId in session; enforce idempotencyKey |
| **REQ-I18N-01** | Bilingual UI (English & Kannada) | All user-facing strings translated; native-speaker review flagged as pending. | `en.json`, `kn.json` | `VERIFIED_LOCAL` | `i18n.test.ts`, `screens.test.tsx` | Native Kannada speaker review | Mark Kannada review as pending in log |
| **REQ-MIGR-01** | Category Migration Reconciliation | Uncommitted pilot category migration reconciled with Prisma migration history for production deployment. | `backend/prisma/migrations/` | `READY_FOR_REVIEW` | SQL inspection plan documented | Review & approval | Documented SQL inspection queries; do not execute against production |

---

## 2. Release Blockers Tracking

| Blocker ID | Associated Defect | Description | Status | Resolution Requirement |
| :--- | :--- | :--- | :--- | :--- |
| **BLOCKER-01** | `DEF-EVID-01` | Evidence photo never uploaded during package preparation. Complaint is prepared with 0 evidence records. | `OPEN [RELEASE BLOCKER]` | Full end-to-end evidence initialization, chunked upload, server SHA-256 computation, magic bytes verification, and attachment to `Complaint`. |
| **BLOCKER-02** | `DEF-HANDOFF-01` | `prepareHandoff` unconditionally marks status `READY_TO_FILE` with fallback to BBMP Sahaaya, even when routing is unverified, null, or outside coverage. | `OPEN [RELEASE BLOCKER]` | When routing is unverified or confidence is not `HIGH`, status must remain `DRAFT` and generate an explicit "Draft — authority needs verification" package; never `READY_TO_FILE`. |

---

## 3. Category Migration Reconciliation Plan (REQ-MIGR-01)
**IMPORTANT**: Per instructions, **NO migration commands are executed against any database yet**. The uncommitted migration directory `backend/prisma/migrations/20261016000000_seed_pilot_categories/` is preserved untouched.

### Step 1: Verification Queries (To run upon DBA access)
To verify existing rows and Prisma migration table state without modifying the database:
```sql
-- 1. Check existing categories in database
SELECT category_id, code, name_en, name_kn, verification_status FROM "IssueCategory";

-- 2. Check Prisma applied migrations ledger
SELECT id, migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at ASC;
```

### Step 2: Evaluation of Reconciliation Methods (To be selected after review)
- **Option A (If rows were inserted via manual SQL script in production)**:
  Use Prisma CLI to mark the migration as already applied without re-running SQL:
  `npx prisma migrate resolve --applied 20261016000000_seed_pilot_categories`
- **Option B (If database does not yet have the categories)**:
  Apply via standard Prisma migration:
  `npx prisma migrate deploy`
- **Option C (If partial rows exist)**:
  Execute idempotent `INSERT ... ON CONFLICT (code) DO UPDATE` script, then mark resolved.

*Selection will be finalized only after human review of Step 1 query outputs.*

---

## 4. Explicit Pending Non-Functional & External Requirements
These items remain explicitly unverified until external confirmation or human validation occurs:
1. **Email Ownership Verification**: Requires transactional email provider (e.g. AWS SES/SendGrid) configuration.
2. **Phone SMS OTP Verification**: Requires Telecom Regulatory Authority of India (TRAI) DLT entity registration and SMS gateway.
3. **Native-Speaker Kannada Review**: Kannada strings are currently machine/developer-translated and require formal review by a native Kannada speaker.
4. **Verified Government Jurisdiction Boundaries**: Official Ward and Service Area GIS polygons from BBMP/GBA/Survey of India require formal validation before marking `VERIFIED`.
5. **Official Grievance Portal API Integration**: No scraping or reverse engineering allowed; direct submission requires formal MoU or published API credentials. Assisted filing (`READY_TO_FILE` / `FILED_BY_CITIZEN`) is the only approved mode.


## 2026-10-19 — place search and partial-photo-save batch
- REQ-SEARCH-01 VERIFIED_LOCAL: explicit Search/Enter, India results, preview then confirm before pin update. PlaceSearch and backend place-search tests cover no typing requests, stale query/language/location and errors. Live provider/phone QA still required.
- REQ-EVID-RECOVERY-01 VERIFIED_LOCAL: same-origin authenticated binary proxy, 5MB/magic/hash guards, checkpoint retry, partial-save messages. Actual production storage configuration remains unverified.
- REQ-EVID-PREVIEW-01 VERIFIED_LOCAL: owner-only status/content verifies stored hash and serves private/no-store photo preview. Unknown/unavailable objects never display as verified.
- REQ-DETAIL-TRUTH-01 VERIFIED_LOCAL: no fabricated SLA; draft cannot enter official reference; separate location source and ward-verification labels.
- REQ-EVID-RESUME-01 VERIFIED_LOCAL: original owner and photo hash required to restore pending draft context. No original photo/context means no automatic repair. Lost init responses remain a known pending-row limitation.
Verification: 159 backend tests / 112 frontend tests; both builds and secret scan pass. No dependencies, schema change, production writes, commits or deployment. Existing untracked category migration preserved.
