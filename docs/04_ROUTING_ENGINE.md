# Authority Routing Engine

## Inputs
GPS + accuracy, issue category, ward/corporation boundaries, ServiceAreas, department mappings, available channels.

## Output
Authority, department, submission method, routing explanation (plain language), confidence level (HIGH/MEDIUM/MANUAL_CHECK), fallback official channel.

## Flow
GPS → point-in-polygon (PostGIS) → City Corporation & ward → issue category → check ServiceAreas (utility / road owner) → department → authority → channel → adapter

## Rules
- Do not assume one issue always belongs to one authority. Water/sewage → utility service area first; roads → ownership check (corporation vs arterial/NH).
- If GPS accuracy is poor (e.g. > 50 m — tune in testing) or the point lies near a boundary, ask the citizen to confirm on a map.
- If no rule matches or data is missing: return MANUAL_CHECK with the general helpline; never guess.
- Citizen can override authority with a reason; log overrides for improving rules.

## Ward fallback and road ownership
- No ward polygon available: route by City Corporation, then ask the citizen to pick the ward (see 03). Never fabricate a ward.
- No corporation polygon either: use the GBA-level result plus manual corporation/ward selection.
- Road issues: if ownership data exists, use it (corporation, PWD, NHAI, BDA). If it does not, or the point is on a suspected arterial/highway, return MANUAL_CHECK with the corporation as the default filing target and a note that ownership is unconfirmed.

## Citizen review
Show detected issue, pinned location, responsible authority and WHY before preparing the complaint.

## Tests
Table-driven tests with known coordinates per corporation, boundary edge cases, out-of-city points, missing data.
