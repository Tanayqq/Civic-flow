# 25_FAILURE_AND_EDGE_CASES.md — CivicFlow Failure, Defect & Edge Case Ledger

## Channel evidence model — local work, 2026-10-21

H5 is now implemented locally and supersedes the earlier no-H5 phase note below. Separate identity, scope and ownership gates pass 269 backend and 160 frontend tests; both builds pass. RailMadad remains inactive with identity UNVERIFIED. No production import, deployment, commit or push. See docs/34_CHANNEL_EVIDENCE_MODEL.md for validation and local migration history details.

## Assisted-filing implementation — local work, 2026-10-20

Plan 24 is implemented against the existing resolution types, adapters, authentication and evidence flow; no v3/H5 model is required. Backend packages reload from server data, verified channel choice is explicit, opening attempts remain distinct from citizen filing, and saved reports link to assisted filing. New nullable channel evidence/instruction/limit fields and opt-in in-app reminder dates use one NEW migration. Existing data is not promoted to VERIFIED. Local tests/review are recorded in docs/32_ASSISTED_FILING_LOCAL.md. Real channel activation and Android/iPhone checks remain external acceptance gates. No commit, push, deployment or production migration in this implementation batch.


## Railway intake phase 2 additions

- DEF-RAIL-SCOPE-01 VERIFIED_LOCAL: expired/unsupported/conflicting intake rules cannot prepare a
  package; station and scope evidence are rechecked. Tests: station-intake.test.ts and integration.
- DEF-RAIL-IDENTITY-01 VERIFIED_LOCAL: no photo/geocoder station guesses; search then explicit
  confirmation, with query/context invalidation. Tests: station-picker.test.tsx and integration.
- DEF-RAIL-DATA-01 OPEN: actual nationwide reviewed station directory and category acceptance
  mappings are absent. No live coverage or effective field assignment has been verified.
- DEF-DRAFT-RECONFIRM-01 OPEN: historical photo-complete drafts need an authorized edit/reconfirmation
  path for new clarification/station fields. Do not fabricate answers or create silent migrations.

## Routing phase 1 regression additions (2026-10-19)

- DEF-ROUT-DATE-01 VERIFIED_LOCAL: source-document dates were incorrectly labelled as review
  dates. CodeRabbit raised this as minor. A new nullable Ward.verification_date, source-preserving
  evidence, seed validation and distinct UI labels correct it. No historical dates were backfilled.
  Covered by strict-routing.test.ts, routing-contract.test.ts and routing-clarification.test.tsx.

- DEF-ROUT-ANS-01 VERIFIED_LOCAL: old category/pin/photo answers could carry to another context.
  Answers now bind to category, coordinates and photo timestamp; capture resets them. The latest
  answer/context response alone can enable preparation. Covered by routing-clarification.test.tsx.
- DEF-ROUT-ANS-02 VERIFIED_LOCAL: question changes could make persisted answers stale.
  Server revalidates bilingual snapshots before preparation; mismatches block without changing state.
  Covered by handoff-safety.test.ts.
- DEF-ROUT-ANS-03 VERIFIED_LOCAL: JSONB property ordering made an identical retry appear changed.
  Standard-library deep equality compares snapshots. Changed content under the same key returns 409.
  Covered by routing-answers.integration.test.ts.
- DEF-ROUT-PROV-01 VERIFIED_LOCAL: legacy confidence and linked department labels could be trusted
  without complete provenance. Typed contract checks evidence; draft creation ignores client ward/
  confidence; strict lookup checks department-authority identity. Covered by routing-contract.test.ts,
  strict-routing.test.ts and routing-answers.integration.test.ts.
- DEF-ROUT-INTAKE-01 PARTIALLY_VERIFIED_LOCAL (superseded by phase 2): station identity and intake preparation are implemented locally.
  Do not treat local tests as proof of nationwide routing. Activation still needs verified scope, sourced
  station data and rollout checks. See 31_NATIONAL_STATION_INTAKE.md; source records remain unverified.
- DEF-ROUT-EXPIRY-01 OPEN: no approved source-expiry/review interval or measured error rate yet.
  Future expiry policy and independent pilot sample must not be replaced with claimed accuracy.

## Ledger Schema
For every defect and edge case:
- **Defect ID**: Stable unique identifier.
- **Affected Flow**: Capture, Location, Draft, Routing, Evidence, Handoff, Status.
- **Reproduction Steps**: Step-by-step trigger.
- **Expected Behaviour**: Correct product behavior per `AGENTS.md`.
- **Actual Behaviour**: Behavior in existing codebase.
- **Root Cause**: Architectural or implementation bug.
- **Severity**: Critical, Major, Moderate, Minor.
- **Fix**: Required changes.
- **Regression Test**: Automated test ensuring no regression.
- **Verification Result**: Local test outcome.
- **Unresolved Risk**: Limitations that persist.

---

## Defects and Edge Cases

### DEF-EVID-01: Evidence Photo Never Uploaded During Preparation [RELEASE BLOCKER]
- **Affected Flow**: Evidence Upload / Complaint Preparation
- **Reproduction Steps**:
  1. Capture a photo in `CaptureView`.
  2. Click "Proceed to Review".
  3. In `ReviewView`, select a category and click "Prepare Filing Package".
  4. Inspect database table `Evidence` for the newly created `Complaint`.
- **Expected Behaviour**: The processed photo is uploaded to `/api/evidence/init`, written via presigned upload/local storage, verified via `/api/evidence/:id/complete` (checking magic bytes and computing server SHA-256), and linked to the complaint.
- **Actual Behaviour**: Frontend `ReviewView.tsx` only calls `api.createComplaint` and `api.prepareHandoff`. The `sessionStorage` item `current_evidence` is never transmitted to the backend. The created complaint has 0 evidence records attached.
- **Root Cause**: Missing API integration wiring between frontend review submission and `/api/evidence` endpoints.
- **Severity**: **Critical [RELEASE BLOCKER]**
- **Fix**: Wire `ReviewView.tsx` `handlePreparePackage` to execute evidence initialization, upload, and completion sequentially before transitioning to handoff. If upload fails, alert user and allow retry without losing draft.
- **Regression Test**: Integration test in `screens.test.tsx` verifying `api.initEvidence`, `api.uploadEvidenceChunk`, and `api.completeEvidenceUpload` are called and the complaint displays the attached evidence.
- **Verification Result**: `IN_PROGRESS` (Active Release Blocker)
- **Unresolved Risk**: Network disconnection during chunk upload requires retry button and preservation of base64 image in storage.

---

### DEF-HANDOFF-01: `prepareHandoff` Unconditionally Sets READY_TO_FILE with Hardcoded Sahaaya Channel [RELEASE BLOCKER]
- **Affected Flow**: Complaint Preparation / Authority Handoff
- **Reproduction Steps**:
  1. Create a complaint with coordinates outside Bengaluru or with an issue type matching BWSSB, BESCOM, or Railway.
  2. Invoke `POST /api/complaints/:id/prepare`.
  3. Inspect response `complaint.status` and `handoffPackage`.
- **Expected Behaviour**:
  - If authority routing has no verified match or is unverified, the complaint must NOT be labeled `READY_TO_FILE`.
  - It should be saved as a draft with clear status indicating "Draft — authority needs verification".
  - It must never hardcode Sahaaya 2.0 or Central City Corporation for an issue belonging to another authority (e.g. Railways, BESCOM, BWSSB).
- **Actual Behaviour**: Backend `complaint.controller.ts` falls back to `{ authority_id: 'auth-blr-central-corp', endpoint_ref: 'Namma Bengaluru (Sahaaya 2.0) app' }` and unconditionally sets `status: 'READY_TO_FILE'`.
- **Root Cause**: Placeholder fallback implementation in `prepareHandoff` violating non-negotiable product rule and requirement 4.
- **Severity**: **Critical [RELEASE BLOCKER]**
- **Fix**: Check routing status of the complaint. If `routing_confidence !== 'HIGH'` or authority is unverified / null:
  - Do NOT transition status to `READY_TO_FILE`. Keep as `DRAFT`.
  - Prepare a Draft Package with `channelVerified: false`, `isDraft: true`, and label "Draft — authority needs verification".
- **Regression Test**: Test in `complaint.test.ts` verifying unverified or outside-coverage complaint prepared via `/api/complaints/:id/prepare` remains `DRAFT` and is not marked `READY_TO_FILE`.
- **Verification Result**: `IN_PROGRESS` (Active Release Blocker)
- **Unresolved Risk**: Citizen must be guided on how to follow up manually when no verified authority exists.

---

### DEF-LOC-01: Gallery Photo Automatically Assigned Current Device Live GPS
- **Affected Flow**: Capture / Gallery Location Confirmation
- **Reproduction Steps**:
  1. Open `CaptureView` while device geolocation is granted.
  2. Click "Upload from Device" and select a gallery photo taken earlier or at a different location.
  3. Observe whether `locationSource` remains `'live_gps'` and `gpsLat`/`gpsLng` are set to the *current* device position.
- **Expected Behaviour**: For gallery uploads, the system must clearly distinguish current device location from where the issue occurred. Device GPS must not be silently attached as the issue location. Later GPS watcher updates must NOT overwrite an unconfirmed gallery upload. The citizen must be prompted to explicitly confirm or set the issue location on the map.
- **Actual Behaviour**: Prior to Phase 2 fix, current device GPS was attached with `isLiveCaptured = false`, but coordinates and `locationSource` retained current device GPS.
- **Root Cause**: `handleFileInputChange` did not reset `locationSource` to `'unknown'`, and geolocation watcher did not guard against updating when `!isLiveCapturedRef.current`.
- **Severity**: **Major**
- **Fix**:
  1. In `handleFileInputChange`, set `isLiveCaptured = false`, `isLiveCapturedRef.current = false`, reset `gpsLat = null`, `gpsLng = null`, `gpsAccuracy = null`, and `locationSource = 'unknown'`.
  2. In geolocation `watchPosition` callback, guard with `if (!isLiveCapturedRef.current) return;` to prevent later GPS fixes from attaching to a gallery upload.
  3. Render explicit `gallery-location-notice` requiring citizen to set issue pin on map.
- **Regression Test**: Tests in `frontend/src/tests/screens.test.tsx` verifying:
  - Gallery upload with active GPS resets coords to null and `locationSource` to `'unknown'`.
  - Late GPS callbacks do not attach device coordinates to unconfirmed gallery uploads.
  - Retaking photo restores in-app camera flow and live GPS tracking.
- **Verification Result**: `VERIFIED_LOCAL`
- **Unresolved Risk**: Citizen may not remember exact coordinates of past photos; manual landmark description must be supported.

---

### DEF-LOC-02: Map Picker Opening Without Coordinates Default-Centers Without Clear State
- **Affected Flow**: Map Pin Picker
- **Reproduction Steps**:
  1. Open `MapPinPicker` with `selectedLat = null`, `selectedLng = null`.
  2. Map centers on `[12.9716, 77.5946]` (Bengaluru center).
  3. Observe whether coordinates are emitted without user interaction.
- **Expected Behaviour**: Opening the map must never select its default center as a confirmed location. Unknown coordinates must remain unknown until an explicit tap/click places a pin.
- **Actual Behaviour**: Pin is not placed, and no coordinates are emitted; UI displays clear `map-pin-unselected` message indicating no pin has been placed.
- **Root Cause**: Risk of auto-selection if initialCenter was passed to `onChange`.
- **Severity**: **Minor**
- **Fix**: `MapPinPicker` requires explicit user click or marker drag before invoking `onChange`. Renders explicit message `No pin placed. Click on the map to select a location.` when coordinates are null.
- **Regression Test**: Test in `frontend/src/tests/screens.test.tsx` verifying opening map with null coordinates does not emit coordinates until user explicitly clicks map.
- **Verification Result**: `VERIFIED_LOCAL`
- **Unresolved Risk**: Users on small mobile screens might accidentally pan instead of tap.

---

### DEF-ROUT-01: Railway Station Premises (Yeshwantpur) Mistaken for Municipal Jurisdiction
- **Affected Flow**: Authority Resolution / Routing Engine
- **Reproduction Steps**:
  1. Query `/api/authorities/resolve?lat=13.0235&lng=77.5502&issueType=pothole_road_damage`.
  2. Location is inside Yeshwantpur Railway Station premises (or railway concourse).
- **Expected Behaviour**: The routing engine should identify whether the issue is inside Railway station premises (Indian Railways / South Western Railway - RailMadad) vs public municipal road outside. If ambiguous, ask targeted ownership question ("Is this inside the railway station/premises?").
- **Actual Behaviour**: The engine matches the nearest city ward polygon and routes to Municipal Corporation (BBMP / Central Corp) instead of South Western Railway.
- **Root Cause**: Routing engine only checks municipal ward polygons; does not evaluate premises boundary polygons or asset ownership.
- **Severity**: **Major**
- **Fix**: Add premises layer to authority routing engine. For Yeshwantpur Station, if coordinates fall within station polygon, evaluate category and prompt for clarification if needed.
- **Regression Test**: Unit test in `backend/src/tests/authority.test.ts` for coordinates `(13.0235, 77.5502)`.
- **Verification Result**: `IN_PROGRESS`
- **Unresolved Risk**: Official cadastral survey boundaries for railway land are pending external government records (`BLOCKED_EXTERNAL`).

---

### DEF-DRAFT-01: Draft Created Without Authority Verification Labeled as READY_TO_FILE
- **Affected Flow**: Review & Save Draft / Handoff
- **Reproduction Steps**:
  1. In `ReviewView`, enter a description and unverified category.
  2. Click "Save Draft".
  3. Inspect saved status and handoff instructions.
- **Expected Behaviour**: State must remain `DRAFT` with clear label "Draft — authority needs verification".
- **Actual Behaviour**: Previously attempted to prepare handoff as `READY_TO_FILE`.
- **Root Cause**: Lack of dedicated draft save endpoint that preserves draft state without invoking handoff preparation.
- **Severity**: **Major**
- **Fix**: Implement `saveDraft` in `ReviewView.tsx` and ensure complaints created with unverified routing maintain status `DRAFT`.
- **Regression Test**: `draft-save-screen.test.tsx` verifying draft saving preserves unverified state and does not mark `READY_TO_FILE`.
- **Verification Result**: `VERIFIED_LOCAL`
- **Unresolved Risk**: None.


## DEF-EVID-PARTIAL-02 — partial live save (2026-10-19)
Observed: phone screenshot shows draft created in My Reports plus generic photo-save error. Root cause of that live attempt is unconfirmed; direct bucket upload/CORS is a risk, not a proven cause.
Fix verified locally: proxy all photo uploads through authenticated backend, return safe storage errors, distinguish partial save, reuse evidence checkpoint; owner-only inspection and resume controls.
Edge coverage: invalid bytes, hash mismatch, storage write failure, wrong-owner status/content, pending/unavailable objects, expired legacy presigned URL no longer used by client, stale place queries, same-photo recovery, wrong-owner/mismatched-photo recovery rejection.
Remaining: live production storage/phone test; backend initialization still lacks deduplication after a lost init response; old drafts without retained original photo/context cannot be automatically repaired. No repair-time promise or official acceptance inferred.


## DEF-EVID-RECOVERY-03 — CodeRabbit duplicate resume (2026-10-19)
CodeRabbit raised one major issue: recreating an idempotency key from changed review UI state after recovery could create another draft. Verified root cause included lost citizen-entered address and original AI category restoration.
Fix: pending context retains original idempotency/checkpoint keys. Matching user/photo/content recovery fetches the original owner-authorized DRAFT by complaintId and never calls create again. Detail restores the citizen-confirmed category and address, with no fabricated model confidence. Changed content is a separate save; failed original recovery cannot silently create another complaint.
Validation: six orchestration + ten detail + six draft screen tests pass (22 total); frontend build passes. Backend unchanged by this correction; prior full backend 159 pass. Secret scan 210 files, zero detections. No commit/push/deployment.
