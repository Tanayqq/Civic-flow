# 45 — GBA 2025 ward verification record

Verified by: **Kabir** · Dates: **2026-11-24** (358 wards), **2026-11-25** (11 more) · Result: **all 369 wards VERIFIED** in `authority-data/wards.geojson`.

## Sources

| What | Source |
|---|---|
| Ward boundaries (geometry) | OpenCity, "GBA Final Wards Map With Population – Dec 2025" (KML, 8 Dec 2025, licence: Other (Public Domain), source listed as GBA) — https://data.opencity.in/dataset/gba-wards-delimitation-2025/resource/9013d656-8051-4e2d-9648-46efd0d86d3d |
| Final ward lists, 19 Nov 2025 | Karnataka Gazette (Rajapatra) extraordinary notifications, copies on OpenCity: Central No. 734 (UDD 289 BBS 2025), North No. 737 (UDD 292), South No. 738 (UDD 293), West (UDD 291), East (UDD 290) |
| Corrections, 1 Dec 2025 | Karnataka Gazette corrigenda: Central No. 771, East No. 772, North No. 773, South No. 774, West No. 775 |

Each promoted ward's `source` is its corporation's 19 Nov gazette page on OpenCity; `candidate_source` keeps the KML link.

## What was checked

1. **Ward numbers** — every corporation's numbers in the KML equal the gazette list: Central 63, South 72, West 112, East 50, North 72 = 369. None missing or extra.
2. **Ward names** — compared against each gazette's English Annexure II. Clear matches were accepted automatically; every difference was read by eye. All differences are official 1 Dec renames, which the KML already carries:
   - North (No. 773): old 01 Raja Kempegowda Ward → **03 Chowdeshwari Ward**; 02 Akash Ward → **02 Aerocity Ward**; old 03 Yelahanka Old Town → **01 Raja Kempegowda Ward**; 31 Kalyanagar → **Kalyan Nagar**. The KML puts ward 1 on the Yelahanka Old Town area and ward 3 on the north-west area, as the swap requires.
   - West (No. 775): 19 Kengeri → **Shivanapalya**; 20 Hemmigepura → **Kengeri Kote Ward**; 21 Mylasandra → **Kengeri**.
   - East (No. 772): 08 T.C. Palya → **Anandapura**; 10 Medahalli → **Basavanapura**; 11 Basavanapura → **Krishnanagar**; 12 Chikka Devasandra → **Devasandra**; 13 Devasandra → **Rajarajeshwari Temple Ward**; 49 Shivanasamudra Ward → **Doddakannelli Ward**.
   - South (No. 774): 03 Kumaraswamy Layout → **Yarab Nagar**.
3. **Spot checks** — MG Road, Majestic, Whitefield ITPL, Yelahanka and Jayanagar 4th Block each fall in exactly one ward of the expected corporation.


## Added 2026-11-25

| Ward | How |
|---|---|
| East 49 **Doddakannelli Ward** | KML still said "Shivanasamudra Ward". Name corrected from corrigendum No. 772 (renamed, boundary unchanged); that corrigendum is the record's `source`. |
| North 2 Aerocity, West 21 Kengeri | Multi-piece (MultiPolygon). Names confirmed by corrigenda No. 773 and No. 775, which are their `source`. |
| East 28 Byrathi, South 67 Bandepalya | Multi-piece (MultiPolygon). Numbers and names match the 19 Nov gazettes. |

| Central 15 Indiranagar, 16 New Thippasandra; South 56 Doresanipalya, 60 Bilekahalli, 65 Garvebavi Palya, 66 Singasandra | Boundaries modified by corrigenda No. 771 and No. 774 (Part B). Compared OpenCity's 19 Nov map ("Final Wards Map – 369 Wards", resource dbe57ae6-a72f-426e-917b-e55b3b22a87b) with the Dec map, ward by ward in PostGIS: the only shapes that differ are exactly these six (in neighbouring pairs 15/16, 56/60, 65/66; 2–7% of area) plus North 1/3, whose numbers the North corrigendum swapped. So the Dec map carries the corrigenda boundary changes. Each ward's `source` is its corporation's corrigendum. |

The Ward table now stores MultiPolygon (migration `20261125000000_ward_multipolygon`); single polygons converted unchanged.

## Limits

- Boundaries were not compared line-by-line with the gazette's written boundaries or official maps; the gazette states the map prevails. The geometry is OpenCity's digitisation, not a file published by GBA.
- Name matches that were clearly equal were accepted by script, not read individually.

## City corporations and GBA (verified 2026-11-24, by Kabir)

| Record | Evidence |
|---|---|
| `apex-gba` Greater Bengaluru Authority | Official site https://gba.karnataka.gov.in (live, titled "GBA - Greater Bengaluru Authority"). |
| `lb-blr-central/north/south/east/west` | Name matches the heading of that corporation's 19 Nov 2025 gazette ward notification (source link per record). That gazette refers to the five as "newly established" city corporations; its preamble cites UDD 183 BBS 2025 (02-09-2025), which constituted the Ward Delimitation Commission, not the corporations themselves. The GBA home page shows all five by name. |

**Official websites** (each opened on 2026-11-24 and checked that it names its corporation): https://bengalurucentral.karnataka.gov.in, https://bengalurunorth.karnataka.gov.in, https://bengalurusouth.karnataka.gov.in, https://bengalurueast.karnataka.gov.in, https://bengaluruwest.karnataka.gov.in.

**Still unverified:** `dist-bengaluru-urban` (its code "BLRU" has no official source found; the district site https://bengaluruurban.nic.in shows no code) and `state-karnataka`. Production seeding stays blocked by these and 45 other records (authorities, departments, issue categories, sample service areas, channels and routing rules).

## Re-running

```powershell
cd backend; npm run promote:wards -- --verified-by "<name>" --evidence-url "<gazette link>" --corporation <corp> --apply
```
