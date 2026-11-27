# Kannada review plan

68 Kannada strings in CivicFlow were translated by an AI assistant and have **not** been checked by a native speaker. This plan gets them reviewed and back into the app.

The sheet: [kannada-review-sheet.csv](kannada-review-sheet.csv) — opens in Excel or Google Sheets.

## 1. Who

One native Kannada reader, ideally:
- comfortable with everyday Bengaluru civic words (ward, city corporation, footpath, drain, manhole);
- able to read formal government Kannada (the gazette uses ನಗರ ಪಾಲಿಕೆ for "city corporation");
- not the person who wrote the strings.

A second reader is worth it only for the 5 answer options (step 3, priority 1).

## 2. What they get

- The CSV: one row per string, with `english`, `kannada_now`, and where it appears.
- 15 minutes on a phone with the app in Kannada (language switch at the top), so they see the strings in place: start a report, reach the review screen, open "Suggest nearby landmarks", and open the trust page.

## 3. Priority order

| Priority | Rows | Why |
|---|---|---|
| 1 | 5 `answer:` rows | Citizens' answers decide who the complaint is routed to. A wrong word (e.g. drain vs manhole) sends it to the wrong authority. |
| 2 | 28 `ui:trust.*` rows | Privacy and data-use promises; must be accurate and plain. |
| 3 | 14 `ui:landmark.*`, 8 `ui:guest.*`, 5 `ui:nearby.*`, 4 `ui:handoff.*`, plus `ui:home.subtitle`, `ui:reports.noReports`, 2 `ui:capture.*` | Everyday screen text. |

## 4. How to fill the sheet

- Fill `reviewer_status` on **every** row: `OK` if the current Kannada is correct, `CHANGED` if not. A row with no status has not been reviewed.
- For `CHANGED` rows, write the corrected Kannada in `reviewer_kannada` and a short reason in `reviewer_notes` (e.g. "too formal", "wrong meaning").
- Keep anything in double curly braces exactly as it is, e.g. `{{name}}`, `{{meters}}` — the app fills these in. (2 rows have them.)
- Keep it short: these appear on buttons and small screens.
- Do not change the `id`, `where` or `english` columns.

Words to keep consistent across all rows (confirm or correct once in notes):

| English | Current Kannada |
|---|---|
| city corporation | ನಗರ ಪಾಲಿಕೆ |
| ward | ವಾರ್ಡ್ |
| footpath | ಪಾದಚಾರಿ ಮಾರ್ಗ |
| rainwater drain | ಮಳೆನೀರು ಚರಂಡಿ |
| manhole | ಮ್ಯಾನ್‌ಹೋಲ್ |
| slab (over a drain) | ಚಪ್ಪಡಿ |

Expected effort: about 1–2 hours for one reviewer.

## 5. Applying the corrections

When the filled CSV comes back:
1. Corrections go into `frontend/src/i18n/kn.json` (`ui:` rows) and `authority-data/routing-questions.json` (`answer:` rows), by `id`.
2. Run the frontend tests (they check every English key has a Kannada key) and the backend tests.
3. CodeRabbit review, commit, push (Vercel redeploys the screen text).
4. Load the answer options into production: `npm run seed:routing:questions -- --apply` with production's connection string, then check the live review screen in Kannada.
5. Record the reviewer's name and date at the top of this file.

## 6. Done when

- Every row has `reviewer_status` set to `OK` or `CHANGED`, and every `CHANGED` row has a correction.
- The corrected text is live and the reviewer has seen it on a phone.
- Not in scope: Kannada strings written before 2026-11 by the original team; review them the same way if needed.
