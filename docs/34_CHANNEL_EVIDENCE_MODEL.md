> **SUPERSEDED — historical snapshot only.** Do not use its reviewer, date, record counts or activation wording as current evidence. See docs/36_MIGRATION_DATA_AND_RAILMADAD_AUDIT.md and authority-data/railway-intake-catalog.json.

Current RailMadad data and reviewer state supersede this historical phase snapshot: see 36_MIGRATION_DATA_AND_RAILMADAD_AUDIT.md.

# Channel evidence model — local implementation, 2026-10-21

Identity, intake scope and ownership now have independent UNVERIFIED, VERIFIED, CONFLICTING and NOT_ESTABLISHED statuses. Legacy verification does not promote any of them. Reviewed statuses require a personal reviewer, a valid nonfuture review date and an evidence reference. Verified scope and ownership additionally require their respective statements; verified identity requires a checked HTTPS URL and a successfully loaded page.

Identity permits a neutral official-system link or a matching reviewed helpline. Scope wording requires scope evidence for the applicable rule and channel. Responsible-authority wording requires ownership evidence. An identity-only channel is an explicit citizen choice, never an automatic municipal fallback. Existing premises questions, including Not sure, are reused; bilingual safety text discourages approaching hazards. AI does not decide routing.

Inactive records are never offered. Production rejects SAMPLE records; nonproduction demos show DEMO DATA - not verified. For channel/rule records, production seed validation requires active=true and reviewed identity/scope/ownership statuses, and rejects SAMPLE. Legacy UNVERIFIED is not a gate for these records; other record types retain their legacy verification requirements. Real RailMadad identity remains UNVERIFIED, scope and ownership remain NOT_ESTABLISHED, exact category remains unset, and every prepared channel/rule remains inactive. Previously supplied limited human review metadata is retained without elevating identity.

One additive migration, 20261021000000_channel_evidence_model, was applied only to localhost. The local database already contained columns from four older migrations whose history entries were missing; those existing structures were inspected and the local migration history reconciled before applying the new migration. No applied migration file was edited.

Validation: backend 269 tests in 24 suites; frontend 160 tests in 13 suites; both builds passed. Secret hygiene scan passed. Railway loader dry-run passed (applied=false; one authority, five channels, zero stations, five rules). New channel-evidence-model.test.ts covers 24 validator/gate cases; authenticated integration tests cover explicit identity-only choice and uncertain premises. Frontend tests cover wording, inactive/unverified gates and production demo hiding. Existing frontend bundle-size warning remains.

No production import, deployment, commit or push was performed. Real channel activation and device/browser acceptance remain outside this local phase. Test fixtures with VERIFIED statuses are clearly SAMPLE data and are not authority seed data.

Follow-up name validation, fresh migration replay and current test results: see 35_CHANNEL_EVIDENCE_FOLLOWUP.md.
