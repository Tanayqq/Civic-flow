# Database backups

## What is backed up

- **Nightly copy:** the `Nightly database backup` workflow (`.github/workflows/backup.yml` in the **private** repository `Tanayqq/civicflow-backups`) runs at 02:00 IST. It dumps the production database with `pg_dump`, encrypts the file with a passphrase (AES-256, `gpg`), and keeps it as a workflow artifact for **30 days**. That repository must stay private, because anyone signed in to GitHub can download a public repository's artifacts; the workflow refuses to run if it is public.
- **Neon's own restore:** the free plan can restore to any point in the **last 6 hours**. Use that first for a mistake noticed quickly.
- **Not included:** photos. They are stored in Cloudflare R2, not in the database.

## Secrets

| Secret | What it is |
|---|---|
| `BACKUP_DATABASE_URL` | **Direct** (not pooled: no `-pooler` in the host) connection string for `backup_reader`, a read-only Postgres role on the production branch. It can read every table and change nothing. |
| `BACKUP_PASSPHRASE` | The encryption passphrase. Keep a copy in a password manager: **without it the backups cannot be opened.** |

Both live only in the secrets of `Tanayqq/civicflow-backups`. This repository holds a second copy of `BACKUP_DATABASE_URL` only, for the error check (`48_ERROR_ALERTS.md`): if the role's password changes, update both. Never commit them or paste them into chat.

## Restore a nightly copy

Always restore into a **new Neon branch or a local database first**, check it, and only then decide what to change in production. Never restore straight over production.

1. Find the run and download the file (artifacts are named `civicflow-YYYY-MM-DD.dump.gpg`):

   ```
   gh run list --repo Tanayqq/civicflow-backups --workflow backup.yml --limit 10
   gh run download <run-id> --repo Tanayqq/civicflow-backups --name civicflow-YYYY-MM-DD.dump.gpg
   ```

2. Decrypt it (asks for the passphrase):

   ```
   gpg --decrypt --output civicflow.dump civicflow-YYYY-MM-DD.dump.gpg
   ```

3. Restore into an empty database that has PostGIS available, using a Postgres 18 `pg_restore` and a **direct** (not pooled) connection:

   ```
   pg_restore --no-owner --no-privileges --dbname "<target database URL>" civicflow.dump
   ```

4. Check row counts against what you expect, then delete the decrypted `civicflow.dump`. It holds citizens' data unencrypted.

## Data transfer limit

Each backup downloads the whole database from Neon, which counts toward the free plan's monthly data-transfer allowance; running out suspends the database for the app as well. The workflow checks the database's size on disk first and stops, before downloading anything, if it is over **50 MB**. This is a rough safety net, not an exact transfer cap: a dump can transfer somewhat more than the on-disk size. In December 2026 the database was 21 MB and the project had used 265 KB of its 5 GB allowance, so nightly backups leave plenty of room. Look at Neon's usage page every month or so; if transfer climbs toward the allowance, or the check trips, move to a paid plan or back up less often before raising the limit.

## Checking it works

- Each night's run shows in the private repository's Actions tab. A failed run emails whoever last edited the workflow's schedule, if their Actions email notifications are on.
- Last restore test: 23 December 2026, all 24 tables matched production.
- Test a restore every few months, and after any Postgres version change.
