# Trust page evidence and pre-launch checks

This notice describes inspected code, not legal compliance. It must not be presented as a compliance certification.

Code reviewed: browser image processing and authenticated evidence uploads; AI service (configurable OpenAI-compatible endpoint, default Groq); geocoding; private case and community routes; account export and deletion.

Deletion removes active photo objects linked to the account before removing database records and clearing the session cookie. If photo storage fails, the account and database records remain so deletion can be retried. Photos already removed during the attempt may no longer be available. Missing objects are safe to retry. This does not erase object versions, already-orphaned objects from older app versions, provider logs, backups/recovery branches, upstream records or device downloads. Anonymous totals remain.

Provider documentation checked 25 October 2026:
- https://render.com/docs/logging — retention depends on workspace plan. This deployment's plan/retention and any external log streams were not reverified; no period is promised.
- https://neon.com/docs/introduction/restore-window — restore history is a project/plan setting. This project's configured history window, manual exports and retained recovery branches have not been reverified; no erasure period is promised.

Unverified deployment details: exact database/backend/photo/AI processing regions, current AI provider and its account-specific retention, storage object lifecycle/versioning, backup/recovery-branch retention and external log retention. The user's Singapore description is not independently reverified for this notice.

Before public launch:
- [ ] CONTACT_EMAIL is a real address controlled by the operator, configured and monitored; its account is protected by two-factor sign-in. Empty contact must render an explicit notice and in-app export/deletion actions, with no email-response promise.
- [ ] Confirm and document every provider, processing region, retention window and backup/recovery branch policy from actual account settings.
- [ ] Confirm active-photo deletion on the rehearsal storage provider, verify version retention and review whether older deployments left orphaned objects.
- [ ] Review Kannada wording with a native speaker.
- [ ] Apply and rehearse the new migration through the approved rollout before deploying code. Never infer a pending-migration count from older chat notes.

Metrics: daily raw interaction totals, no user/report/IP/device identifier in ProductMetric; client-reported interactions are not unique people or confirmed actions. Landmark proportion is computed privately from Complaint.landmark. Provider request logs may still contain operational metadata and have separate retention.

Local aggregate check: from `backend`, run `npx tsx src/scripts/report-product-metrics.ts`. It prints only host/database and aggregated counts and refuses non-localhost databases. Landmark share describes the current saved value, not what was filed externally. Nearby draft opens are separate from follow-up clicks.

Local rollout rehearsal (7 November 2026): applied the first ten migrations to a fresh PostgreSQL/PostGIS database, created a synthetic account, then deployed the landmark and metrics migration. The account survived and Prisma reported no schema drift. With production-mode cookie settings and a versioned LocalStack 4.4.0 S3 bucket on localhost, the API uploaded and verified photos, deleted the requested account and its active photo, preserved the other account and its photo, and accepted a deletion retry. The removed photo’s older version remained behind a delete marker. This verifies the local S3-compatible path; it does not verify the deployed bucket, its version lifecycle, or provider retention settings.
