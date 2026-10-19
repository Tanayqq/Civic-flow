# Routing phase 1: typed decisions and citizen clarification

## Implemented locally

Public authority resolution now returns `resolution_type`, evidence record IDs with sources,
review metadata, bilingual explanations, reason codes, requested questions and citizen answers.
The pure contract distinguishes CONFIRMED_AUTHORITY, OFFICIAL_INTAKE_CHANNEL and
NEEDS_MANUAL_CHECK. It rejects missing/invalid provenance, non-VERIFIED records, AI verifiers,
incomplete required evidence, unanswered questions and unresolved ownership ambiguity.

The public resolver uses strict spatial/rule checks in all environments. It does not promote
unverified development previews to a confirmed authority. It checks linked department/authority
identities and refuses confirmation if the question catalog is absent.
The resolver never imports the AI layer; a regression test makes AI imports fail.

Database-backed question definitions are provided for all five categories, in English/Kannada,
with at most two observable questions and an unsure choice. They are application prompts,
not official ownership claims. Special-premises answers conservatively block municipal
confirmation. They do not create a railway, metro, airport or highway owner.

Complaint creation validates choices against current database question definitions and stores
server-generated bilingual snapshots labelled citizen_reported. Client confidence and ward claims
are ignored. Answers enter the draft recovery identity. The same idempotency key cannot replay
different complaint content. The package includes the citizen's answers without claiming they
establish official ownership.

Category, coordinates and photo changes invalidate local clarification context. Failed-photo
recovery restores answers for the original complaint/photo. Saved answers are visible in report
details. Typed manual results disable preparation but allow saving a draft.

Preparation rechecks persisted answers against current question definitions and the current route.
Stale answers block preparation. Prepared routing evidence and selected channel provenance are
stored; repeated preparation refreshes changed evidence without duplicating readiness history.
JSONB object ordering is ignored during equality checks, preserving valid retries.
Ward source-document dates are separate from actual verification dates. Existing ward review
dates remain null; neither the seed importer nor resolver invents a review date from publication.

## Phase 1 activation status (superseded by phase 2)

Phase 2 (`31_NATIONAL_STATION_INTAKE.md`) adds OFFICIAL_INTAKE_CHANNEL preparation when a
reviewed station and intake rule match. No reviewed station directory or intake rules are activated
in production, so nationwide railway operation is not claimed as complete. Missing reviewed data
blocks activation; migration review, historical-draft reconfirmation and deployment QA also remain
rollout requirements. An authority URL alone never proves intake acceptance.
No authority, coverage polygon, road owner or channel has been newly marked VERIFIED.
Named human source review, accepted category mappings, source-refresh/expiry policy and a
hand-reviewed accuracy sample remain requirements. Kannada needs native-speaker review.
No error-rate percentage is claimed.

## Migration and rollout

New migration only: `20261019000000_routing_answers_and_evidence` adds IssueCategory.routing_questions,
Complaint.routing_answers and Complaint.routing_evidence. No applied migration was edited.
An additional NEW migration `20261019001000_ward_review_date` adds nullable Ward.verification_date.
It intentionally backfills no values. This separate migration was added after review, rather than
editing the first migration already tested locally. Both additive changes were tested locally.
Only these additive SQL statements were applied directly to the verified loopback development
database for tests; this did not mark a Prisma migration as applied in production.
Only the question definitions were loaded locally. No full authority seed was run.

`npm run seed:routing:questions` is a dry run. After approved migration rollout,
`npm run seed:routing:questions -- --apply` changes only existing categories' question definitions
in a transaction. It neither creates authorities nor changes verification status. Do not run the
full production seed to bypass current unverified authority-data blockers.

Production migration deployment needs separate review of the excluded, manually-applied category
migration and its migration-history reconciliation. Schema must precede backend rollout; questions
must be loaded to make the clarification UI available. Backend/client deployment order and source
review must be checked before release. No commit, push or production write is authorized here.

## Tests and review

Policy tests use clearly labelled SAMPLE fixtures, never real ownership claims. They cover each
result type, source/verification failures, answer-dependent outcomes and the no-AI boundary.
Local API/database tests cover bilingual answer persistence, invalid choices, forged metadata,
untrusted client confidence, typed question responses and idempotency conflicts.
UI tests cover answer changes, coordinate/photo invalidation and distinct intake wording.
Handoff tests cover stale snapshots, verified channel checks and history-preserving evidence refresh.
Final full suites passed: 198 backend tests across 18 files and 121 frontend tests across 10 files.
Both production builds passed. Secret scan passed on 237 files; existing React act/router warnings
remain non-failing. CodeRabbit's first review raised 0 issues; the second raised 1 minor issue:
source_date was incorrectly exposed as verification_date. It was corrected with a separate nullable
review-date column, source-preserving evidence/UI labels and new backend/frontend regression tests.
The final full suites/builds include this correction; a third external review was not run.
