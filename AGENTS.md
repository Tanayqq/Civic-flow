# AGENTS.md — rules for the coding agent (place at repo root)

## Working method
1. Work on ONE phase at a time (see 14_IMPLEMENTATION_PHASES.md). Do not build ahead.
2. Each phase ends with passing tests and its acceptance criteria met. Stop and report.
3. Ask before adding dependencies or changing the stack.

## Non-negotiable product rules
- Never show "Submitted" unless a submission actually succeeded and was confirmed. In assisted-filing mode use READY_TO_FILE and FILED_BY_CITIZEN (citizen-confirmed).
- Never display a status ("In progress", "Resolved") unless it came from a verified official source. Citizen-entered info is labelled "reported by you".
- Never scrape, automate, or reverse-engineer any government portal or app.
- Never claim media is tamper-proof. Use "Captured in-app" wording.
- AI suggests; the citizen confirms before anything is prepared or filed.
- Never invent authority data, contacts, endpoints or boundaries. Use only records in /authority-data with a source and verification_date. Unknown → "needs manual check".

## Engineering rules
- Secrets only in environment variables; never in frontend code or the repo.
- Use provider interfaces for: AI, storage, geocoding, notifications, authority adapters.
- Authority data lives in /authority-data seed files and is loaded into PostgreSQL/PostGIS. No authority logic hard-coded.
- Design tokens centralised; changing visuals must not touch business logic.
- Server computes and stores the evidence hash. Client hash is advisory only.
- All submit endpoints are idempotent (Idempotency-Key).
- Validate all input and uploads (type, size, magic bytes). Rate-limit public endpoints.
- Every feature ships with unit tests; every phase with an integration test.
- UI supports English and Kannada from the start (i18n keys, no hard-coded strings).
- Run CodeRabbit vulnerability review (`coderabbit review --uncommitted --agent`) before any commit; address critical and major findings prior to committing.
