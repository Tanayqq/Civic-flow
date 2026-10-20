# Assisted filing — Plan 24 implementation

This phase uses Plan 24 and the existing routing contract. It does not introduce
the v3/H5 verification model. The supplied plan is preserved in
24_ASSISTED_FILING_IMPLEMENTATION_PLAN.md. No dependencies were added.

## Implemented behavior

- GET /api/complaints/:id/handoff reloads the server-built package, available
  channels and actual opening-attempt history. It is authenticated, read-only,
  checks ownership and uses private/no-store caching. Session-storage flags never
  establish channel verification in an actual complaint route.
- POST /:id/handoff-opened requires authentication, global CSRF protection,
  explicit consent and an Idempotency-Key. It rechecks the channel, complaint and
  finalized photo bytes. READY_TO_FILE means prepared; it never means submitted.
- A citizen may select a reviewed channel while responsibility remains unknown.
  The selection is stored as citizen-reported with scope_confirmed:false and
  NEEDS_MANUAL_CHECK. No municipal fallback or inferred maintenance owner is added.
- Existing mark-filed and reference endpoints keep filing citizen-reported. A
  recorded opening attempt is not proof that the external page loaded or accepted
  a complaint. The app never fills, scrapes, embeds or submits government forms.
- Copy feedback waits for clipboard success. Failure exposes selectable text.
  A new-tab placeholder is reserved during the click; current server validation
  precedes navigation. Popup failure offers an explicit alternative. A failed
  server check must not navigate to a formerly verified endpoint.
- Photo sharing/download uses the existing authenticated content endpoint and
  locally created object URLs. The citizen attaches the photo on the official
  channel themselves. Returning users can explicitly confirm filing and add a
  reference. Reopening a saved report restores server state.
- An optional seven-day follow-up is persisted and displayed in My Reports once
  due and the opted-in citizen returns. There is no background SMS/email worker,
  proactive-delivery promise, invented official status or resolution deadline.
- Link problems create an audit record for review; citizen feedback never
  automatically verifies a record or changes ownership.

## Channel data and link gates

New migration 20261020000000_assisted_handoff adds nullable max_chars,
instructions_en, instructions_kn, exact_category_label, evidence_ref and
link_checked_at to SubmissionChannel, plus reminder fields on Complaint. No
existing applied migration was changed. Only the loopback development database
received this new schema during implementation. It is NOT applied to production.

An actionable channel needs active VERIFIED provenance, a real reviewer/source/
date, reviewed linked identity, evidence reference, nonfuture link-check date,
safe endpoint and an exact official category label. Placeholders are rejected.
One channel record maps to one issue category so its exact label cannot silently
be used for several different official categories. Missing values stay null.
The railway catalog importer accepts the new nullable fields without populating
or approving them. No production authority URL or phone number was introduced.

Runtime code validates recorded endpoints; it does not contact government sites
to prove availability. A recorded check cannot guarantee future uptime. Human
review must establish identity, accepted scope, exact category and actual working
link before activation. New tests use clearly labelled SAMPLE .invalid fixtures;
those fixtures are not a live routing directory and are cleaned up locally.

The package's map link uses Google's documented Maps URLs search syntax:
https://developers.google.com/maps/documentation/urls/get-started
with api=1 and encoded confirmed coordinates. This is a navigation link, not an
authority filing URL or a source of ownership. No Google API key is required.

## Text, language and limits

Packages use neutral English/Kannada template labels and confirmed stored facts.
Citizen descriptions remain verbatim and explicitly attributed; they are not
silently translated or AI-rewritten. Consequently, a citizen's own first-person
words can remain in that attributed description. The template adds no first-person
claims. This is a deliberate factual-preservation qualification to Plan 24's
blanket first-person rule.

Imported photos do not gain a claimed original capture time. Recorded device GPS
accuracy is distinguished from confirmed issue-pin accuracy. Exact official
category labels remain as reviewed, including their original language.

max_chars is optional and means Unicode code points in this implementation.
Do not put a byte limit into it. No limit is inferred when the official channel
does not document one. A shorter description is explicitly labelled abbreviated;
location, map, reference, citizen clarification and photo caveats remain. If even
the required facts cannot fit, the app keeps the full text and blocks opening
with an explanation rather than silently discarding material facts.

Only bare reviewed filing endpoints are opened. This batch does not generate
email bodies, WhatsApp text parameters, government form fields or undocumented
mobile-app links. Those plan conveniences require documented channel capability
and are not represented as implemented here.

## Remaining acceptance checks

- Named human verification and source-backed channel/category records. Existing
  unverified records remain inactive for filing actions; this code alone cannot
  make a successful real authority handoff available.
- Actual Android/iPhone clipboard, popup, native share and phone/email-handler
  checks. Browser unit tests do not establish real-device behavior.
- Native-speaker review of the new Kannada wording.
- Approved migration review and authorized deployment after this local phase.
- Official API-based submission remains separate; no official receipt or repair
  guarantee is claimed by this assisted-filing work.

Final automated test/build/review results are appended after verification.

## Final local verification — 2026-10-20

- Backend: 237 tests passed across 23 suites; build passed.
- Frontend: 145 tests passed across 13 suites; build passed (existing bundle-size warning).
- Secret scan: 265 files, zero detected secrets or tracked environment files.
- CodeRabbit completed review of 26 files and raised three minor issues. Fixed reminder changes after opening, redundant short-text option, and concurrent link-report unique conflicts. Focused rerun: 13 backend and 18 frontend tests passed; both builds passed.
- No commit, push, deployment, production migration, or official complaint submission performed in this phase.
