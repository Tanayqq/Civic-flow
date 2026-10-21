> Subsequent implementation in docs/41_IDENTITY_ONLY_OFFICIAL_LINK.md resolves the parent-directory production-validation blocker below. Scope/ownership remain unconfirmed. No production rollout has occurred.

# RailMadad identity-only review — local record, 2026-10-21

The citizen explicitly confirmed: personally checked the screenshot page, submitted no complaint, and authorized recording their identity-only review today. Applied to chan-railmadad-station-entry only: active=true, identity_status=VERIFIED, intake_scope_status=NOT_ESTABLISHED, ownership_status=NOT_ESTABLISHED, reviewer as confirmed, date_checked=2026-10-21, checked homepage URL, page_loaded_ok=true, screenshot filename evidence_ref and helpline_displayed=139. The latter is recorded only as displayed for Security/Medical Assistance. No telephone channel or general maintenance helpline claim was created. exact_category_label=null; coverage_statement and ownership_statement=null. supported_issue_types unchanged: CivicFlow directory placements, not accepted RailMadad categories.

The channel is eligible for a neutral official-system link after explicit citizen selection; it does not create confirmed intake scope or ownership. No automatic complaint submission. The parent authority-directory stub remains UNVERIFIED with its previous pending-review provenance; the limited channel review does not silently promote it.

## Premises rule

Zero rules retained. Existing IntakeRule has one issue_type and participates in scope-resolution logic. One identity-only premises rule across five screens cannot be expressed without either category duplication or changing the rule design. No scope rules were fabricated. The existing premises question remains; manual citizen selection is labelled as such and does not prove ownership.

## Dry run (localhost only, no --apply)

From backend: npx tsx src/scripts/load-railway-intake.ts

```text
wouldUpsertAuthorities: [auth-indian-railways-intake]
wouldUpsertChannels: [chan-railmadad-station-entry]
wouldUpsertStations: []
wouldUpsertRules: []
{ applied: false, authorities: 1, channels: 1, stations: 0, rules: 0 }
```

No local or production records were written by the dry-run. No Neon connection, production migration, commit, push or deployment. Full tests are permitted to create/delete local test records.

## Production command and blocker

The loader's production invocation, from backend with production URLs supplied privately in that same PowerShell session, is:

```powershell
$env:NODE_ENV = 'production'
npx tsx src/scripts/load-railway-intake.ts --apply
```

DO NOT RUN THIS YET. Current production validation rejects the UNVERIFIED parent authority-directory stub. It requires a separate, explicitly scoped provenance decision; no validator exception was added. The identity-only channel itself passes production channel validation. Production also needs the reviewed migration/recovery/rehearsal rollout before importing or deploying this code. The actual pending migration count remains unverified. The command above was not executed.

## Tests

Added six real-catalog gate tests for completed identity-only evidence, neutral manual result, inactive hiding and missing reviewer/date/evidence rejection. Existing catalog assertions now expect the confirmed local channel but still require production catalog rejection for the parent stub. Full backend: 314 tests across 26 files passed. Effective URLs were checked and printed only as host=localhost database=civicflow_dev. Backend build passed. Full frontend: 160 tests across 13 files passed; build passed with the existing bundle-size warning.

Private screenshot copies remain outside the repository. docs/33 now distinguishes visible screenshot observations from the explicit human identity-only attestation. No category mapping, visit date inferred from the incident-date field, or claim of having read earlier drafts is added.
