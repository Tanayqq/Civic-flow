# Phase 0: source-backed routing audit

## Local verification results

- Source-registry command passed; no database writes.
- Backend: 179 tests passed across 16 files, including 18 source-audit checks.
- Frontend: 115 tests passed across 9 files; existing React act/router warnings remain.
- Backend TypeScript and frontend production builds passed.
- Secret scan: 222 files, zero secrets or tracked env files.
- Git whitespace check passed. No commit/push or CodeRabbit review performed in this phase.
- The pre-existing untracked category migration remains untouched.

Checked 2026-10-19. Status: local source catalog and safety checks implemented; production
activation blocked pending named human review and issue/geographic scope evidence.

## Scope and safeguards

- National Indian Railways station intake first. No YPR-only routing rule.
- Non-railway coverage starts with Bengaluru, then Karnataka; no Bengaluru fallback elsewhere.
- The machine-readable source registry is `authority-data/routing-source-registry.json`.
- Every claim remains UNVERIFIED and disabled. Source discovery is not human certification.
- No existing seed record is promoted; sample geometries are unchanged. No new production
  seed execution, schema migration, deployment, portal submission, commit or push occurs here.
- Phase 0 validator forbids runtime activation, missing evidence references, unreviewed VERIFIED
  claims, index-only verification, more than two questions, and missing bilingual/unsure options.

## Evidence findings

RailMadad's public station form was read directly: mobile OTP, description, incident date,
type/subtype and photo/document/video attachments up to 5 MB. The Ministry of Railways PIB
release of 2020-02-20 describes national intake, field-unit assignment and reference numbers.
Those are intake facts, not proof of repair responsibility for a photographed opening.
The 2026-03-25 release was located in the official index but not used as read evidence here.
Sources: `src-railmadad-form`, `src-railway-assignment`.

The BBMP-published Sahaaya Play listing was read directly. It describes multi-department
registration and tracking for Bengaluru citizens. It does NOT establish acceptance of every
road or utility complaint or reliable automatic assignment under current restructuring.
The current GBA homepage index lists Sahaaya Public Grievance, but direct retrieval timed out.
The legacy staff mapping index lists Road Maintenance, Electrical and Garbage Related labels;
direct retrieval returned 502. These index-only observations cannot activate a runtime rule.
Sources: `src-sahaaya-publisher`, `src-gba-current`, `src-bbmp-staff-mapping`.

The BWSSB complaint page index shows categories and complaint areas, but direct retrieval timed
out. BESCOM supply conditions distinguish public-light power arrangements from bodies owning
public places; this does not prove who repairs a particular lamp. No utility route is enabled.
Sources: `src-bwssb-complaint`, `src-bescom-supply`.

## Five-category ownership audit

- Garbage: current service boundary, special/private premises and intake scope missing.
- Pothole/road damage: road-segment owner missing; station flooring is not necessarily a road.
- Water/sewage: network ownership and public versus private plumbing missing.
- Streetlight/electrical hazard: the combined category conflates lamp maintenance and supply
  hazards. Must disambiguate; never route every streetlight to BESCOM.
- Open manhole: image alone cannot distinguish sewer, stormwater, cable chamber or excavation.
  No blanket BWSSB/municipal ownership inference is allowed.

All five have bilingual observable follow-up definitions in the registry, at most two per case.
They are not yet shown or persisted by the UI. Kannada needs native-speaker review. Answers
must never silently become certified ownership statements.

## Next implementation contract

`resolution_type` must be one of CONFIRMED_AUTHORITY, OFFICIAL_INTAKE_CHANNEL or
NEEDS_MANUAL_CHECK. Confidence is not a substitute for this type.

CONFIRMED_AUTHORITY needs verified asset/coverage/rule evidence. OFFICIAL_INTAKE_CHANNEL
needs verified issue/geographic acceptance and channel assignment scope. Missing or conflicting
evidence returns NEEDS_MANUAL_CHECK with a reason code and any relevant questions.
Unverified development previews must never yield the first two public result types.

Include record IDs, rule IDs, source/review dates and citizen answers used in the decision.
Persist answers and preparation evidence in a NEW migration, not AI JSON or edited applied
migrations. Bind answers to location/category context; invalidate on changes. Only the server
decides jurisdiction. No AI imports or calls in routing logic.

Before filing say "Official channel for filing"; never "Filed with". After actual citizen filing,
references remain reported-by-you until verified by an authorized official source.
Only user-observable questions, no more than two at a time, and no requests to inspect a hazard.

## Required failure cases and measurement

Test missing/stale sources, date expiry policy, overlapping boundaries, shared asset ownership,
wrong/ambiguous station names, changed pins, railway/metro confusion, unsupported issues,
old draft recovery, forged client confidence/authority IDs and official-channel outage.
Log redirects/corrections for manual review; never auto-promote VERIFIED or learn a routing rule.

Pilot measurements must independently count wrong confirmed-owner routes, wrong intake routes,
manual/clarification results and successful acknowledgements. Use a hand-reviewed sample and
report sample size and uncertainty. No accuracy percentage or promise of rare unresolved cases
is justified yet. A valid schema/source URL proves structure, not factual truth or availability.

## Remaining human/external requirements

Named verifier reviews exact source claims; current Bengaluru category and acceptance policy;
station-directory provenance and update process; official asset/road datasets where available;
Kannada review. No API key alone supplies authoritative land ownership. No new key is needed
for the local source-audit implementation.
