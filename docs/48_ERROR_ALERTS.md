# Error alerts

`.github/workflows/uptime.yml` runs every 2 hours (GitHub often starts it late). It fails when:

- the site or its database does not answer, or
- the server recorded a problem since the previous check.

GitHub emails a failed run to whoever last edited the schedule or re-enabled the workflow, and only if that person is watching the repository and has **Email** on under GitHub Settings > Notifications > System > Actions.

Open the failed run from the email. Each problem is one line: where, what, how many times, and when it last happened. For example:

`POST /api/complaints/:id/handoff - DATABASE_ERROR - 4 time(s), last at 23 Dec 21:40 IST`

| Line starts with | Meaning |
|---|---|
| `GET /api/…`, `POST /api/…` | That request failed on our side. Look at Render's logs around that time. |
| `AI classification`, `AI drafting` | The AI gave up, so the citizen got the manual path. Check Groq's status and limits. |
| `AI - DAILY_CAP_REACHED` | Our own `AI_DAILY_GLOBAL_CAP` was reached. |
| `Server - CRASHED` | The server stopped and was restarted by Render. |

The next check goes green if nothing new happened, so a green run means "no new problems", not "fixed". Counts are per 15-minute window, so a problem that continues across a check can include a few already reported.

## What is stored

One `AuditLog` row (`action = 'server_problem'`, no user) per kind of problem per 15 minutes: the route with IDs removed, a fixed code, and a count. Never descriptions, photos, addresses, phone numbers, report IDs or error messages. The check reads it with the read-only `BACKUP_DATABASE_URL` secret (see `47_BACKUPS.md`). This repository is public, so anyone can read these lines in the run logs: keep them free of personal data.

## Limits

- Alerts can take 2 hours or more. For faster ones, send them from `recordServerProblem()` to a chat webhook.
- While the database is down nothing can be recorded; the check's own database test covers that case.
- Crashes in a citizen's browser are not reported.
