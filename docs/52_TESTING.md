# 52. Automated testing (2027-01-02)

## Commands

Start the local database first: `docker compose up -d`.

| What | Command | Time on the development laptop |
|---|---|---|
| Server unit and integration tests | `cd backend && npm test` | about 1 min |
| Website unit and screen tests | `cd frontend && npm test` | about 30 s |
| Browser journeys, desktop and phone | `cd frontend && npm run test:e2e` | about 2 min |
| Lint, types | `npm run lint`, `npm run typecheck` in either folder | seconds |
| Coverage | `npm run test:coverage` in either folder | as the tests |
| One journey | `cd frontend && npx playwright test --project=phone -g "expired session"` | |
| One server test file | `cd backend && npx vitest run src/tests/citizen-lifecycle.integration.test.ts` | |

Run the server and website suites one after the other: together they can overload a laptop and time out.

## Safety

- Tests make their own databases, `civicflow_test` and `civicflow_e2e`, and refuse a database on any other computer (`backend/test-database.ts`). Before this, server tests used whatever `DATABASE_URL` named, normally the working database.
- AI, maps, photo cloud storage and contact email are switched off. Browser tests block every address except the local website. The app takes no payments and sends no email or SMS.
- People, reports and the official channel are invented (`SAMPLE`, `example.com`, `example.invalid`). Passwords in browser tests are random. Each journey deletes its account.

## Plan, by risk

| Priority | Risk | Unit | Integration | Browser |
|---|---|---|---|---|
| 1 | Seeing another person's report, photo or data | | every private route, signed out and as another person (`route-permissions`); export | stranger gets "not found" |
| 1 | Forged or expired session | | expired, altered, unsigned, wrong key, deleted account | expired mid-report |
| 1 | Calling something filed or official when it is not | | history always "reported by citizen" | "filed" locked until the official site was opened |
| 1 | Losing or duplicating a report | | save key replay, conflict, per person; double press | failed photo upload, then retry |
| 1 | Deletion incomplete or too wide | files outside the photo folder | cascade, others untouched | delete, then cannot sign in |
| 2 | Bad input | phone, password, file types, size limits | boundaries, wrong types, broken JSON, extra fields | wrong password |
| 2 | Leaked keys in the repository | each key type | | |
| 2 | Server error shown as "nothing here" | error replies, lost connection | | reports list |
| 3 | Language, navigation | sign-in return addresses | | Kannada after reload |

Payments: not applicable.

## Do the tests catch real mistakes?

Each bug below was added on purpose to a throwaway copy. The named test failed for that reason, then passed once the code was restored.

| Deliberate bug | Caught by |
|---|---|
| Accept a session without checking its signature | `citizen-lifecycle`: 5 session tests |
| Reuse a save key for different details | `citizen-lifecycle`: save key |
| Record the citizen's filing as official | `citizen-lifecycle`: 2 filing tests |
| Delete files outside the photo folder | `storage-provider`: 4 tests |
| Miss leaked Groq keys | `scan-secrets` |
| Send an expired session to the home page | `app-session` |
| Leave the private draft behind after sign-out | `app-session`: 2 tests |
| Allow "I've filed it" before the official site is opened | browser: report and file |

The last one was missed at first, because the check ran while the page was still loading. The check was moved and the bug is now caught.

## Problems the tests found

1. **Fixed:** when a session expired during a report, "Sign In" led to the home page, because the app still thought the person was signed in (`frontend/src/app/App.tsx`).
2. **Fixed:** the secret scan looked for Groq keys with the wrong prefix, missed new-style OpenAI keys, and skipped any file with "dist" in its path, including `authority-data/districts.json`. The corrected scan finds nothing in the repository.
3. **Open:** if a session expires and the person then opens My Reports, the page says "No reports yet" instead of asking them to sign in.
4. **Open:** the email and password labels on the sign-in page are not connected to their boxes, so screen readers may not announce them. The sign-in error is not announced either.

## Not covered

- Real AI, map and cloud photo services, and the live site.
- Safari, Firefox and real phones. The phone run is desktop Edge or Chrome at phone size with a pretend camera.
- The Render and Vercel setup, backups, and migrations on a database with existing data.
- Share links, follow-ups and nearby cases have unit or integration tests, but no browser journey.
- Kannada wording quality, and load testing.
