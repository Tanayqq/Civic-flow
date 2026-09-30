# Complaint Preparation and Filing

## Flow
Capture → AI review → location confirmation → authority confirmation → **prepare package** → file (assisted or integrated)

## Package
CivicFlow ID; issue; description (+language); evidence (media links/download); coordinates & accuracy; capture/server timestamps; authority/department; routing explanation; submission metadata.

## IDs
CF-BLR-2026-000123 (city code, year, sequence). Store the authority reference when known (from API, or entered by the citizen and labelled "reported by you").

## Assisted-filing handoff screen (default)
Shows authority + official channel; one-tap copy of complaint text; download/share evidence; copy coordinates / open map link; button to open the official app/site or call helpline; "I've filed it" confirmation; optional reference-number field.

## States
DRAFT
READY_TO_FILE                    (package prepared)
FILED_BY_CITIZEN                 (citizen confirmed; unverified by authority)
SUBMITTED                        (ONLY via an integrated adapter with confirmed success)
SUBMISSION_FAILED                (integrated mode)
AUTHORITY_REFERENCE_RECEIVED     (from API) / REFERENCE_ENTERED_BY_CITIZEN
AWAITING_AUTHORITY_UPDATE
COMPLETED_WITHOUT_STATUS_INTEGRATION

Never show "submitted successfully" until it actually succeeded.

## Reliability
- `POST /api/complaints/:id/submit` requires an Idempotency-Key; retries never create duplicates.
- Every attempt recorded in `SubmissionAttempt` (adapter, time, outcome, error).
- Duplicate check before preparing: same category within ~30 m and recent window → warn and let the citizen decide (add to existing / continue).
