# Nationwide railway station intake: implementation scope

Official-source review: 2026-10-19. Evidence is recorded in
`authority-data/railway-intake-evidence.json`, intentionally excluded from runtime seed loading.

## Confirmed facts

The Railway Board station list identifies YESVANTPUR / YPR / SBC / SWR.
RailMadad publishes a station-complaint form requiring citizen interaction and mobile OTP.
Neither source establishes a certified station land polygon, the photographed platform number,
the purpose of the floor opening, or a specific maintenance team.

## Current implementation constraint

Complaint has no premises or station-confirmation fields. The shared authority resolver and
prepare endpoint require verified polygon coverage and a verified department. A verified intake
channel alone cannot satisfy that contract. Do not bypass it by promoting sample geometry,
using the address string as ownership evidence, or storing citizen statements in AI output.

## Minimal change proposed for approval

Scope approved in conversation: Indian Railways nationwide; outside-station routing starts
with Bengaluru, then Karnataka, then other states. YPR is a source example, never a special
runtime exception. See `29_ROUTING_SOURCE_AUDIT.md` for Phase 0 findings and blockers.

Add nullable Complaint fields for premises type, confirmed station code, citizen-entered
platform/landmark, and premises-confirmation timestamp. Existing drafts remain unconfirmed.
Use a migration without new dependencies or stack changes.

Add explicit English/Kannada confirmation in review. Persist it through draft creation, resume,
and retry, include it in idempotency identity, and revalidate it on the server.
Unknown or outside premises must never silently resolve to the railway or municipality.

Implement a separately labelled verified-intake handoff for citizen-confirmed railway premises.
It may name the sourced railway organization and RailMadad intake, but must leave the exact
maintenance department and land ownership unverified. Do not reuse HIGH polygon-confidence
or claim verified repair responsibility. Railway officials assign the responsible team.
Persist the prepared route snapshot and provenance for later display and citizen acknowledgement.
Exact storage shape and migration must be reviewed before implementation.

Keep strict municipal polygon routing intact. Unsupported categories and uncertain asset function
require clarification; do not invent RailMadad type/subtype IDs or derive them from private APIs.

## Required verification

- Missing/unknown premises and arbitrary station codes cannot unlock railway handoff.
- Citizen-confirmed station in the sourced national directory, accepted issue scope, valid finalized photo and verified intake can
  prepare a manual intake package with honest verification labels.
- Outside premises, stale confirmation, modified location, and unsupported categories are blocked.
- Resume/retry retains confirmation, does not duplicate the draft, and cannot cross user accounts.
- Server repeats all checks; client-supplied authority IDs/confidence cannot override routing.
- No portal requests, OTP automation, or submission claims occur during tests or preparation.
- Existing municipal handoff tests continue to pass.

## Deployment boundary

No production data was changed during research. The user approved separately labelled confirmed
authority, official intake and manual-check outcomes. Preserve that distinction during implementation.
Production rollout requires migration review, targeted railway data import, local integration
checks, CodeRabbit review, and a separate authorized deployment.
