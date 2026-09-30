# Phase 0 — Bengaluru Findings and Outreach Tracker

Purpose: record what is TRUE, so the agent never guesses. Update as you learn.

## Context (from research, Sept 2026 — re-check)
- BBMP was replaced by the Greater Bengaluru Authority (GBA) with five City Corporations (Central, North, South, East, West). Ward count reported as 369 — **VERIFY** and obtain current boundaries.
- Official grievance system: Sahaaya 2.0 (app "Namma Bengaluru", portal, helpline 1533). Sahaaya 3.0 and "Sahaaya Plus" are in development — **VERIFY** status.
- No public Sahaaya API found. **VERIFY** with GBA IT.

## Outreach tracker
| Date | Contact | Channel | Asked | Status | Next step |
|---|---|---|---|---|---|
| | dcio-it@bbmp.gov.in (cc comm@bbmp.gov.in) | Email | API / partner route / status read-back / 3.0 plans | | Follow up +7d |
| | 1533 | Call | Sahaaya technical contact | | |
| | Pilot City Corporation office | Email/visit | Ward engineer contact | | +14d |

Rule: no reply after ~21 days = "no integration available" → assisted filing (default mode).

## Authorities to model (VERIFY every row)
| Issue | Likely authority | Channel | Verified? |
|---|---|---|---|
| Garbage/sanitation | City Corporation (SWM) | Sahaaya 2.0 / 1533 | |
| Potholes/road damage | City Corporation; arterial/NH stretches may differ (BDA/PWD/NHAI) | Sahaaya 2.0 | |
| Water leakage/sewage | BWSSB | BWSSB channel | |
| Streetlights | City Corporation (some via BESCOM) | Sahaaya 2.0 / BESCOM | |
| Open manholes | BWSSB (sewer) or City Corporation | varies | |

## Data sources to obtain
- [ ] City corporation + ward boundary GeoJSON (source, licence, date)
- [ ] Road ownership data if available (else manual-check rule)
- [ ] Official contact/channel per authority

## Decisions log
- Mode: assisted filing (default). Integration adapter only if written permission/API obtained.
- Pilot language support: English + Kannada.
