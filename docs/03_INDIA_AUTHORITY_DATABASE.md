# Authority Database (Bengaluru pilot, India-extensible)

Do not hard-code authorities in application logic.

## Hierarchy
Country → State → District → Apex body (GBA) → LocalBody (type: city_corporation | municipality | panchayat tiers | other; five City Corporations in Bengaluru) → Ward → Department → Authority → SubmissionChannel
Utilities (BWSSB, BESCOM) are separate Authorities whose service areas overlap City Corporations.

## Entities
- State(state_id, name, code)
- District(district_id, state_id, name, code)
- ApexBody(apex_id, state_id, name, official_website)   // e.g. GBA
- LocalBody(local_body_id, apex_id, district_id, type, name, region_code, official_website)   // formerly CityCorporation; see 21
- Ward(ward_id, local_body_id, number, name, geometry, source, source_date)
- Authority(authority_id, name, type[corporation|utility|state_dept|central], official_website, contact_ref)
- Department(department_id, authority_id, name, supported_issue_types)
- ServiceArea(authority_id, geometry, issue_types)       // for utilities & road ownership
- SubmissionChannel(channel_id, authority_id, method[manual|email|api|whatsapp|phone], endpoint_ref, supported_issue_types, active, verification_date, verified_by, permission_note)

## Seed data
Source of truth = files in /authority-data (JSON/GeoJSON with `source` and `verification_date`), loaded into PostgreSQL/PostGIS by a seed script. No record without a source.

## Principles
- Adding a city = adding seed data (+ optionally one adapter), not rewriting the engine.
- Boundary data changes (BBMP→GBA restructuring): store `source_date`; schedule periodic re-verification.
- Unknown ownership → "needs manual check", never a guess.

## Ward-boundary fallback
Ward boundaries may be unavailable, outdated, or unlicensed (they changed with the GBA restructuring).
1. Preferred: ward polygons from an official source, with source and source_date.
2. Fallback A: match at City Corporation level only (corporation polygons or a coarser official boundary).
3. Fallback B: if even corporation boundaries are missing, use the city-level (GBA) match plus a manual corporation/ward picker.
4. In fallback A/B the citizen picks or confirms the ward from a list; the routing explanation says the ward was chosen by the citizen.
5. Record `ward_source` on each complaint: official_polygon | citizen_selected | unknown.
