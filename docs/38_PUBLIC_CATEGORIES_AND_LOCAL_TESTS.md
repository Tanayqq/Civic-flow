# Public categories and local test follow-up — 2026-10-21

GET /api/categories now selects exactly category_id, code, name_en, name_kn, description_en, description_kn, icon and active. It no longer returns source, verified_by, verification_status or verification_date. New HTTP regression test categories-public.test.ts supplies a row with internal TODO notes, models Prisma projection and asserts the exact response keys, absence of all four private fields and absence of TODO text. No internal-taxonomy schema or data change was made; it remains a proposal.

## Exact stale assertion diff

```diff
     it('seed:prod refuses UNVERIFIED and SAMPLE records', async () => {
       await expect(loadSeedData('prod')).rejects.toThrow(
-        /Production seed guard refuses UNVERIFIED and SAMPLE records/
+        /Production requires active, reviewed channel\/rule evidence, verified other record types, and no SAMPLE data/
       );
     });
```

The function call, production mode, rejects.toThrow assertion and surrounding validation assertions remain unchanged. The expected message changed to match the clarified validator distinction; it does not replace a rejection assertion with a success assertion.

## Local environment and repair

Effective host checks before database tests: DATABASE_URL host=localhost database=civicflow_dev; DIRECT_URL host=localhost database=civicflow_dev. Abort guards reject any other host. No connection strings printed.

Docker Desktop startup failed on stale dockerInference socket, matching the citizen screenshot. Read-only inspection found dockerInference and userAnalyticsOtlpHttp.sock reparse-point files in the runtime folder, no Docker processes running. Preserved the exact runtime folder by renaming %LOCALAPPDATA%/Docker/run to sibling run-socket-backup-20261021-151118, then relaunched Docker Desktop. No socket deletion, container removal, volume reset, factory reset, WSL-wide shutdown or software upgrade occurred. Container/database storage was not changed by this repair. Workaround source: https://github.com/docker/desktop-feedback/issues/460 (report, not a guarantee for every installation).

Focused backend suites: categories-public, seed-validation and channel-evidence-model: 70 tests passed across 3 files. The category HTTP test required permission for a localhost ephemeral listener after a sandbox EACCES; rerun passed. Backend TypeScript build passed. Full frontend suite passed (160 tests/13 files), frontend build passed with the existing bundle-size warning. Full backend result follows after Docker readiness.

No Neon access, production command, import, commit, push or deployment. RailMadad remains inactive and unreviewed; no reviewer attestation has been added.
Subsequent startup passed the inference socket and exposed a second stale socket at LocalAppData/docker-secrets-engine/engine.sock. That directory contained only engine.sock and no Docker processes remained. Preserved both newly recreated run and docker-secrets-engine directories under sibling *-socket-backup-20261021-151252 names, then restarted. No private secret contents were read and no directories were deleted.
## Final full-suite result after recovery

Docker server responded with Engine 29.1.3; existing civicflow_postgres started normally. Full backend suite passed: **302 tests across 25 files** (including the new public-category regression). Full frontend suite passed: **160 tests across 13 files**. Both builds passed. Backend ran only after printing DATABASE_URL host=localhost database=civicflow_dev and DIRECT_URL host=localhost database=civicflow_dev. No skipped backend cases in the successful run. The prior Docker/test blockage is resolved; no restoration seed or migration was required. No Neon access, production command, commit, push or deployment occurred.
