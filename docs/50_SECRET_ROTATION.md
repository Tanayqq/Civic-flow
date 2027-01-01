# Replacing an exposed secret

Use this when a key may have been seen by someone else: committed, pasted into a chat, shown in a screenshot or log, or held by someone who no longer needs it. Never write the value itself in an issue, commit or chat.

**Order for every key:** create the new one, put it where it is used, check the site works, then revoke the old one. If someone may already be using the old key, revoke it first and accept the outage. Deleting a key from a file is not enough: this repository is public and its history keeps the old value, so the key must be revoked.

| Secret | Replace it in | Then update | Side effects |
|---|---|---|---|
| `JWT_SECRET` | `npm run gen:secret` in `backend/` | Render | Signs everyone out. **Guests lose access to their reports for good**, so rotate only if it is exposed. |
| `DATABASE_URL`, `DIRECT_URL` | Neon: reset the app role's password | Render (both) | The site has errors until Render restarts. |
| `BACKUP_DATABASE_URL` | Neon: reset the `backup_reader` password | GitHub secrets in **both** repositories (`47_BACKUPS.md`) | Error checks and backups fail until updated. |
| `BACKUP_PASSPHRASE` | Your password manager | GitHub secret in `civicflow-backups` | Older backups still need the **old** passphrase. Keep it for 30 days; if it was exposed, delete those backups instead. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Cloudflare R2: new API token for the photo bucket only | Render (both) | Photos fail until Render restarts. |
| `AI_API_KEY` | The AI provider's console | Render | Citizens choose the category by hand meanwhile. |
| `GEOAPIFY_API_KEY` | Geoapify's console | Render | Address search is off meanwhile. |

**Check afterwards:** sign in, save a test report with a photo, open it again, and run the `Backend uptime and error check` workflow. Then look at the provider's usage page for activity you do not recognise.

## Values that are already public

These appear in this repository on purpose and must never be used in production: the local database password, and every `JWT_SECRET` in `.env.example`, the README, the CI workflow and the tests, including old commits. The server refuses to start in production with the sample values listed in `backend/src/config/env.ts`, but not with the ones used only in tests. A real `JWT_SECRET` is random letters and digits; if yours contains readable words, replace it.
