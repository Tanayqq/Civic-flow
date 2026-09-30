# Scaling and Expansion

Goal: grow from Bengaluru to the rest of Karnataka, then other states, without rewriting the engine. Growth is mostly a data and operations task, not a code task.

## What already scales
- Authority data is separate from code (seed files loaded into PostGIS).
- Generic hierarchy: Country -> State -> District -> Apex body -> LocalBody -> Ward -> Authority.
- Swappable adapters (ManualHandoff, Email, OfficialApi, Mock) behind one interface.
- i18n from day one: new languages = new translation files.
- Provider interfaces for AI, storage, maps, notifications.

## Design changes to make NOW (cheap now, expensive later)
1. **Rename `CityCorporation` to `LocalBody`** with a `type` field: city_corporation | municipality | town_panchayat | gram_panchayat | taluk_panchayat | zilla_panchayat | other. Update docs 03, 04, 12 and the schema in Phase 1.
2. **Generate the city/region code in CivicFlow IDs from seed data** (e.g. CF-BLR-2026-000123 uses the LocalBody/region code); never hard-code "BLR".
3. **Per-region config in seed data**: supported issue types, languages, handoff instructions, helpline numbers, channel details. No region-specific `if` statements in code.
4. **Issue taxonomy is data-driven** (category table with regional availability), so rural categories can be added without code changes.
5. **Routing rules are data-driven** (rule tables per LocalBody/region), with MANUAL_CHECK as the default when no rule exists.

## What does NOT scale automatically
| Area | Reality | Plan |
|---|---|---|
| Data collection | Each place needs verified boundaries, authority per issue, and a working channel | Use the Phase 0 template per region; no record without source + verification_date |
| Structure differences | Bengaluru (GBA + corporations) does not match other cities or states | Model as LocalBody + per-region rules, not a fixed structure |
| Rural Karnataka | Gram/Taluk/Zilla Panchayats, different grievance systems | Open research item: **VERIFY** channels per panchayat tier before building |
| Portals | Some states have apps, some only helplines | Manual handoff screen has per-region instructions from seed data |
| Issue list | Rural issues (village roads, drinking water supply, drainage) are missing today | Add categories via data; retrain/evaluate AI on new classes before enabling |
| Data freshness | Boundaries and bodies change (BBMP -> GBA) | Store source_date; schedule re-verification (e.g. every 6 months) |

## Operational scaling
- **Storage/cost:** retention limits, client compression, thumbnails, lifecycle rules for old media; track AI cost per complaint.
- **Database:** PostGIS spatial indexes; partition or archive old complaints once volume grows.
- **Queues:** move AI calls and media processing to background jobs (Redis queue) before wide launch.
- **Monitoring:** per-region metrics (complaints, routing overrides, MANUAL_CHECK rate, filing rate).
- **Moderation/support:** spam and abuse controls, report flow, a support contact per region.
- **Legal/privacy:** DPDP compliance applies everywhere; get legal advice before wide launch; review any state-specific rules.

## Expansion gates (do not skip)
Move to the next stage only when the current one meets its gate.

| Stage | Scope | Gate |
|---|---|---|
| 1 | Bengaluru, all five corporations | Routing correct on a hand-reviewed sample; users complete capture -> handoff; MANUAL_CHECK rate acceptable |
| 2 | Other Karnataka cities with corporations (e.g. Mysuru, Hubballi-Dharwad, Mangaluru — VERIFY each) | Phase 0 findings complete per city; same LocalBody type as stage 1 |
| 3 | Smaller towns, then rural Karnataka | Panchayat channels researched and verified; rural issue categories added and evaluated |
| 4 | Other states | Proven demand in Karnataka; per-state Phase 0 done; local-language UI ready |

## Per-region onboarding checklist
- [ ] Local body list and boundaries (source, licence, date)
- [ ] Authorities and departments per issue type
- [ ] Official complaint channels and handoff instructions (verified)
- [ ] Helpline numbers and escalation options (verified)
- [ ] Languages and translations
- [ ] Routing rules and MANUAL_CHECK cases
- [ ] Test coordinates and expected routing results
- [ ] AI evaluation on local images (day/night, rain, local infrastructure)
- [ ] Privacy/legal check for the region
- [ ] Re-verification date set

## Antigravity prompt (use in Phase 1, and again when adding a region)
"Refactor CityCorporation to LocalBody with a type enum. Make issue categories, routing rules, handoff instructions and region codes data-driven from /authority-data. Remove any hard-coded city logic. Add a script that validates a new region's seed data (required sources, verification_date, test coordinates) and fails if anything is missing. Tests must pass for Bengaluru unchanged."
