# Review Changelog — v1 review points and where they were fixed in v2

## Gaps that hurt most
| # | Issue | Fix | Location |
|---|---|---|---|
| 1 | Phase 0 is research the agent cannot do; API/email channel decides adapter design | Phase 0 findings tracker, outreach log, decision rule (no reply ~21 days → assisted filing), "never invent authority data" | 00, 14, AGENTS.md |
| 2 | "Verified live capture" is weak on the web | Server-computed authoritative hash; client hash advisory; "Captured in-app" wording; no tamper-proof claims | 05, AGENTS.md |
| 3 | HTTPS, iOS Safari quirks, permission/GPS fallbacks | HTTPS requirement, iOS/Android testing, denied-permission upload fallback (flagged), map-pin fallback, accuracy display | 05, 04, 14 (Phase 2) |
| 4 | AI provider, thresholds, "Other/unclear" | AiProvider interface, thresholds (>=0.75 / 0.4-0.75 / <0.4), OTHER_UNCLEAR path, evaluation set, schema-validated output | 06 |
| 5 | Jurisdiction data under-scoped; road ownership rule missing | ServiceArea entity, source+date on all records, ward fallback (official polygon → corporation-level → manual pick), road-ownership rule with MANUAL_CHECK | 03, 04, 00 |

## Smaller issues
| Issue | Fix | Location |
|---|---|---|
| Duplicates | PostGIS radius check (~30 m, same category, recent) with warning | 07, 12 |
| Auth choice | Email/Google first; phone OTP later (SMS cost) | 11 |
| Issue/Complaint/Evidence overlap; retries | Issue merged into Complaint; SubmissionAttempt added | 12 |
| `/verify`, `/map/issues`, idempotency | Both endpoints removed; Idempotency-Key on create/submit | 12, 07 |
| Privacy: DPDP Act 2023 | Consent, deletion endpoint, retention, contact point, legal-review note | 13, 12 |
| Non-functional targets, i18n | Upload size/format limits, compression, English + Kannada from day one | 05, 10, AGENTS.md |
| Testing late | Tests and acceptance criteria in every phase | 14, 15, AGENTS.md |
| Phase order | Foundation → evidence → GIS/routing → AI → filing → UI polish → status → hardening | 14 |
| Duplicate folder structure; authority-data vs PostGIS | File 19 removed, layout merged into 11; seed files loaded into PostGIS | 11, 03 |

## Added after review
Bengaluru pilot specifics (GBA, five City Corporations, BWSSB, BESCOM), assisted-filing default and honest state model, AGENTS.md rules file, Antigravity prompt pack (20).

## Added later
21_SCALING_AND_EXPANSION.md: LocalBody generalisation, data-driven regions, expansion gates, per-region onboarding checklist.
