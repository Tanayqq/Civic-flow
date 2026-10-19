# 26_AUTHORITY_VERIFICATION_LOG.md — CivicFlow Authority & Jurisdiction Verification Log

## 2026-10-19 Phase 0 update (supersedes older channel summaries below)

See `29_ROUTING_SOURCE_AUDIT.md` and `authority-data/routing-source-registry.json`.
RailMadad station intake and field-unit assignment have directly read official source evidence.
Sahaaya's official publisher listing supports multi-department intake existence, not universal
issue acceptance or ownership. Other sources failed direct retrieval and remain index-only.
All runtime authority/claim statuses remain UNVERIFIED pending named human review and scope
evidence. Nationwide railways replaces the YPR-only proposed scope. No geographic polygon or
specific maintenance owner has been verified. The older illustrative centroid is not routing evidence.

## 1. Verification Standard
In strict accordance with `AGENTS.md`:
- Never invent authority data, contacts, endpoints, or boundaries.
- Every authority, ward, URL, helpline, and responsibility claim lacking checked official evidence must be `UNVERIFIED`.
- Separate verified channel existence from verified responsibility and geographic coverage. A public intake portal or helpline answering calls does not establish official ward boundaries, asset ownership, or responsible maintenance jurisdictions.
- **Do not reuse Ward 111 or former BBMP authority mappings as established facts.** Greater Bengaluru City Corporation restructuring (Greater Bengaluru Governance Act, 2024) and sample polygons in `/authority-data/` are unverified draft pilot data only.
- Unknown coverage or unverified authority → `needs manual check` (`MANUAL_CHECK`).
- Never scrape, automate, or reverse-engineer any government portal or app.

---

## 2. Separation of Concerns: Channel Existence vs Responsibility & Coverage

| Dimension | Definition | Verification Standard |
| :--- | :--- | :--- |
| **Channel Existence** | A public portal URL, mobile app, or helpline number exists for citizen grievances. | Verified public URL / gazette notice / official charter. |
| **Responsibility Demarcation** | The specific agency legally and operationally tasked with repairing the asset (e.g. platform floor vs municipal approach road; water pipe leak vs road restoration). | Official Citizen Charter, Government Order, or Inter-Agency Operating Agreement. |
| **Geographic Coverage** | Exact territorial boundary polygon within which the authority or ward exercises jurisdiction. | Official Government GIS Shapefile / Cadastral Survey signed by competent revenue/urban development authority. |

---

## 3. Authority Verification Audit Ledger

### RECORD-AUTH-01: Yeshwantpur Railway Station Premises Maintenance
- **Record ID**: `auth-railway-swr-ypr`
- **Responsible Agency**: South Western Railway (Bangalore Division), Ministry of Railways, Government of India.
- **Status Classification**:
  - **Overall Record Status**: `UNVERIFIED` (Draft Pilot Record)
  - **Channel Existence**: `KNOWN_PORTAL_UNVERIFIED_INTEGRATION` (RailMadad portal `https://railmadad.indianrailways.gov.in/` and Helpline `139` are public Indian Railways channels).
  - **Responsibility Demarcation**: `UNVERIFIED` (Demarcation between railway concourse/platforms vs municipal station approach road lacks formal boundary marker data).
  - **Geographic Coverage**: `UNVERIFIED` (Railway property cadastral polygon boundary has not been sourced from Karnataka Bhoomi / Survey of India).
- **Claimed Scope**:
  - Damaged platform flooring, concourse excavation, platform lighting, passenger amenities within railway perimeter.
  - Excludes: Public municipal approach roads outside station property boundary (Municipal Corporation).
- **Indicative Centroid**: `13.0235° N, 77.5502° E` (Yeshwantpur Junction Railway Station, Code: `YPR`).
- **Sources Cited**:
  - RailMadad: `https://railmadad.indianrailways.gov.in/`
  - South Western Railway: `https://swr.indianrailways.gov.in/`
- **Missing Evidence for Verification**:
  - Cadastral polygon boundary coordinates for Yeshwantpur railway station land boundary signed by SWR Bangalore Division or Karnataka Land Records (Bhoomi).
  - Citizen clarification mechanism required: *"Is this issue inside the railway station or passenger concourse premises?"*
- **Operating Constraint**: Assisted filing instructions only (copy formatted grievance summary + direct to RailMadad web / helpline 139). No automated submission.

---

### RECORD-AUTH-02: Shantala Nagar Pilot (Ward 111 / Municipal Corporation)
- **Record ID**: `auth-blr-central-corp`
- **Responsible Agency**: Urban Local Body (Historically BBMP; currently transitioning under Greater Bengaluru Governance Framework).
- **Status Classification**:
  - **Overall Record Status**: `UNVERIFIED` (Draft Pilot Record — **NOT AN ESTABLISHED FACT**)
  - **Channel Existence**: `KNOWN_PORTAL_UNVERIFIED_INTEGRATION` (Sahaaya 2.0 / `https://sahaaya.bbmp.gov.in/` and Helpline `1533` are public municipal channels).
  - **Responsibility Demarcation**: `UNVERIFIED` (Street-level division of responsibility between Municipal Corporation, smart city contractors, and line agencies is unverified).
  - **Geographic Coverage**: `UNVERIFIED` (**Ward 111 polygon in `/authority-data/wards.geojson` is an unverified draft sample polygon**).
- **Why Ward 111 & Former BBMP Mappings Cannot Be Treated As Established Facts**:
  1. The Karnataka Legislature passed the Greater Bengaluru Governance Act (2024), restructuring BBMP into multiple autonomous city corporations (Central, North, South, East, West).
  2. Ward delimitation and corporation jurisdictional boundaries are subject to ongoing government notifications.
  3. The polygon coordinates for Ward 111 in `/authority-data/wards.geojson` are marked `"SAMPLE"` and have never been certified against official Survey of India or Urban Development Department shapefiles.
- **Sources Cited**:
  - BBMP Official Portal: `https://bbmp.gov.in/`
  - Sahaaya 2.0 Portal: `https://sahaaya.bbmp.gov.in/`
- **Missing Evidence for Verification**:
  - Official Gazette notification containing verified GIS shapefile/GeoJSON boundaries for Greater Bengaluru City Corporations and Ward polygons.
- **Operating Constraint**: In runtime, any issue matching `SAMPLE` wards evaluates to `routing_confidence: 'MANUAL_CHECK'` with non-verified warning banner.

---

### RECORD-AUTH-03: Water Supply & Sewerage (BWSSB)
- **Record ID**: `auth-bwssb`
- **Responsible Agency**: Bangalore Water Supply and Sewerage Board (BWSSB).
- **Status Classification**:
  - **Overall Record Status**: `UNVERIFIED` (Draft Pilot Record)
  - **Channel Existence**: `KNOWN_HELPLINE_UNVERIFIED_INTEGRATION` (BWSSB Central Helpline `1916` and portal `https://bwssb.karnataka.gov.in/` exist).
  - **Responsibility Demarcation**: `UNVERIFIED` (Pipeline excavation restoration: joint responsibility between BWSSB excavation and corporation road reinstatement is unverified).
  - **Geographic Coverage**: `UNVERIFIED` (Statutory water supply service boundary polygons and sub-division service areas not loaded).
- **Sources Cited**:
  - BWSSB Portal: `https://bwssb.karnataka.gov.in/`
- **Missing Evidence for Verification**:
  - Verified service area GIS shapefiles for BWSSB service sub-divisions.

---

### RECORD-AUTH-04: Electricity & Distribution Safety (BESCOM)
- **Record ID**: `auth-bescom`
- **Responsible Agency**: Bangalore Electricity Supply Company Limited (BESCOM).
- **Status Classification**:
  - **Overall Record Status**: `UNVERIFIED` (Draft Pilot Record)
  - **Channel Existence**: `KNOWN_HELPLINE_UNVERIFIED_INTEGRATION` (BESCOM Helpline `1912` and portal `https://bescom.karnataka.gov.in/` exist).
  - **Responsibility Demarcation**: `UNVERIFIED` (Streetlight maintenance vs high-voltage distribution cable demarcation is unverified).
  - **Geographic Coverage**: `UNVERIFIED` (BESCOM sub-divisional jurisdiction boundary shapefiles not loaded).
- **Sources Cited**:
  - BESCOM Portal: `https://bescom.karnataka.gov.in/`
- **Missing Evidence for Verification**:
  - Official distribution circle GIS boundaries from BESCOM.

---

## 4. Current Verification Summary

| Authority / Asset | Channel Existence | Responsibility | Geographic Coverage | Overall Status |
| :--- | :--- | :--- | :--- | :--- |
| **Yeshwantpur Railway Station (SWR)** | Known Portal (`139`, RailMadad) | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` |
| **Shantala Nagar / Ward 111 (Central Corp)** | Known Portal (`1533`, Sahaaya) | `UNVERIFIED` | `UNVERIFIED` (Sample polygon) | `UNVERIFIED` (Pilot Draft) |
| **Water & Sewerage (BWSSB)** | Known Helpline (`1916`) | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` |
| **Electricity Distribution (BESCOM)** | Known Helpline (`1912`) | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` |

**Conclusion**: Zero authority records are currently marked `VERIFIED`. All assisted filing preparations must treat authority targets as requiring citizen and operator manual verification (`MANUAL_CHECK`).
