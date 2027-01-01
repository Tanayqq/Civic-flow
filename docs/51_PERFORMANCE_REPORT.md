# Performance report, 2 January 2027

Lab measurements on one developer computer. There is no real-user (field) data, and nothing was measured on the live site.
Use the numbers to compare old with new, not to predict live timings.

## Method

- Old = commit `dbbac4e` without its last review fixes. New = the same code plus the changes listed below.
- Windows 11, 16 GB RAM, Node 22.16, PostgreSQL 16.4 with PostGIS in Docker, Microsoft Edge (headless).
- Throwaway database: 20,000 made-up reports (the test user has 50), 60,000 history rows, 60,103 audit rows, 371 wards.
- Simulated delays: 10 ms database round trip (about 31 ms in practice, because of Windows timers), 30 ms per photo read.
- Server: both versions ran together and received alternating requests. 2 warm-up calls, then 20 timed calls each. Replies were compared byte for byte.
- Pages: 1.6 Mbit/s and 150 ms link, gzip, empty browser each time, old and new alternating. Phone = 375x812 with the CPU slowed 4x.

## Server, milliseconds

| Request | Median old | Median new | p95 old | p95 new | Queries | Photo reads |
|---|---|---|---|---|---|---|
| Filing page, follow-up | 815.2 | 420.2 | 874.1 | 467.9 | 20 -> 20 | 4 -> 2 |
| Filing page | 624.5 | 373.9 | 660.3 | 425.3 | 17 -> 17 | 2 -> 2 |
| Follow-up text | 280 | 135.7 | 328 | 173.2 | 6 -> 6 | 2 -> 2 |
| Report details | 234.4 | 163 | 265.1 | 214.6 | 7 -> 7 | 0 |
| Find the authority | 154.9 | 94.7 | 157.4 | 153.9 | 5 -> 5 | 0 |

Not changed, and no real difference: categories, reports list, nearby reports, photo content. In the 20-call run some p95 values were
higher on the new copy, so three of them were repeated with 100 calls each: categories 34.2 and 34.3, list 169.5 and 170.9, nearby 47.0 and 46.6 (p95 old, new).

All nine replies were identical in old and new.

## Pages

| | Runs each | Old median | New median |
|---|---|---|---|
| Home, phone: main content visible (LCP) | 8 | 2584 ms | 1776 ms |
| Home, desktop: main content visible (LCP) | 6 | 1888 ms | 1306 ms |
| Home, phone: layout shift (CLS) | 8 | 0.397 | 0.067 |
| Home, desktop: layout shift (CLS) | 6 | 0.071 | 0.026 |
| Report with two photos, phone: both visible | 6 | 2757 ms | 2462 ms |
| Report with one photo, phone: visible | 6 | 2403 ms | 2258 ms |

First contentful paint was the same as LCP in every run.
First script download, gzip: 173 KB -> 100 KB. Total script and style download grows by about 10 KB, fetched after the first screen.

API requests while walking home, reports, two reports, filing page, privacy, capture, review and home again: 18 -> 14.

Not measured: response to taps (INP), real phones, real visitors, other browsers, the live site, the Render wake-up delay.

## Changes

| File | Change |
|---|---|
| `backend/.../assisted-handoff.ts` | Independent lookups run together; each photo is read once, three at a time |
| `backend/.../case-guidance.ts`, `follow-up.ts` | Independent lookups run together |
| `backend/.../authority.controller.ts` | Ward, service area and coverage lookups run together |
| `frontend/src/app/App.tsx` | Home loads first, other screens afterwards; a failed download offers a retry |
| `frontend/.../HomeView.tsx` | Same-size placeholders while the categories load |
| `frontend/.../ComplaintDetailView.tsx` | One photo request instead of two; the content route already verifies the photo |
| `frontend/src/services/api.ts` | The public category list is shared between screens for five minutes |

Only the public category list is kept in memory. Reports, photos and identity are asked for every time.

## Trade-offs

- The filing page can hold up to three photos (5 MB each) in memory at once, before it was one. Render's free plan has 512 MB.
- Requests use several database connections at once. Many simultaneous users were not load-tested.
- The saved category list expires after five minutes, but a screen only asks again when it is next opened. Before, every visit to it asked.

## Remaining bottlenecks, each needs a decision

1. Indexes, which change the production database. Measured on the test database, old -> new: audit lookup 8.485 -> 0.194 ms,
   status history 6.613 -> 0.073, evidence 3.650 -> 0.043, observations 6.701 -> 0.040, deleting a user 58.1 -> 2.3.
   Cost: about 2.9 MB at this size; 5,000 audit inserts took 86.6 ms without and 78.0 ms with them, so no measurable write cost.
   Columns: `AuditLog(entity_id)`, `AuditLog(user_id)`, `StatusHistory(complaint_id)`, `Evidence(complaint_id)`.
2. The reports list sends 236 KB for 50 reports. Trimming it changes the API reply.
3. The free Render server sleeps, and waking it takes far longer than anything above.

## Undo

Revert the one commit that contains these changes. There are no database changes.

## Raw server timings, milliseconds

| Request | Old | New |
|---|---|---|
| categories | 28.7 31.4 30 31.4 42.2 31.3 27.9 30.3 42.1 43 43.5 31.9 28.9 30.5 40.5 31 29 30.6 27.8 31.4 | 61.7 58.5 32.5 27.5 31.1 25.5 31.2 42.1 31.1 77.7 62.5 41.8 30.6 28.7 31.9 44.5 31 60.2 30.8 29.4 |
| authority resolve | 157.5 153.8 156.5 157.4 153.9 152.1 155.5 154.3 154.7 156.3 155 154.5 154.6 152.2 157.1 155.9 156 154.9 155.7 154.3 | 119.6 153.9 94.7 94.1 122.9 93.6 93.4 123.8 90.4 123.9 124.7 91.7 123.1 94.9 93.3 91.8 94.5 156.7 95.7 92.5 |
| reports list (50) | 136.1 139.8 133.1 162.2 134.8 154.7 136.5 141.1 133.4 145 159.7 168 134 155.3 151 140.9 134.8 142.4 138.1 150.2 | 251.4 235.2 137.7 145.1 229.7 133.1 158.5 135.6 140.8 175.8 170.6 158.4 134.8 133 153.3 136.3 137.3 137 138.6 160.3 |
| report detail | 260.4 213.7 223.7 216.2 239 235.2 229.4 246.7 239.5 247.4 228.1 265.1 241.2 213.4 301 216.2 223.6 234.4 250.6 214.9 | 217.1 213.6 154.5 185.4 214.6 163 156.1 160.3 201.3 156.7 151.1 169.7 152 159 185.5 171.4 174.3 158 153.4 174 |
| follow-up pack | 295.1 263.4 295.6 264 279.3 279.5 267.7 280 313.5 339.1 328 314.5 277.8 280.8 281.1 262.9 276.5 292.9 294.7 278.4 | 181 124.6 123.6 124.7 122.6 138.4 150.4 139.2 135.7 158.3 173.2 139.2 137.5 125.4 152.8 126.3 137.1 124.7 125.4 127 |
| filing page | 616.5 623.8 622.9 623.5 619.7 629.9 624.5 647.2 635.3 660.3 693.5 659.1 616.3 641.3 640.5 623.8 619.3 634.9 634.6 619.4 | 2735.3 425.3 391.7 355.9 359.7 361.2 373.2 359.1 388.2 394.4 370.6 405.9 374.5 395.1 362.1 373.9 360.3 375.3 378.1 359 |
| filing page follow-up | 819.2 784.3 785.7 807.3 786.6 805.7 804.7 815.2 807.7 886.1 874.1 846.1 817.7 853.4 869.6 831.7 837 869.1 788.1 781.3 | 650.6 399.2 387.3 399.5 385.2 384.9 467.1 427.8 417 434.6 467.2 419.7 421.3 436.2 467.9 420.2 391.2 418.9 452.4 452.7 |
| nearby | 29.3 31 76.7 47.8 44.8 29.3 47.4 31.7 45.8 29.1 45 29 39.5 46.2 45.3 30.1 28.4 45.7 46.1 31.1 | 77.4 30.5 46.2 90.9 30.9 30.1 29.4 29.4 92.6 58.6 46.1 29.8 45.7 54.7 30.4 59.2 77.5 45.8 44.8 30 |
| photo content | 111 100.6 97.8 110 96.2 94.8 112.2 112.2 112.1 107.9 112.8 107.2 113.1 97.2 110.1 91.3 96.7 106.6 97.6 93 | 171.1 100.8 105.3 162.2 97.5 95.4 95.8 95.7 186.2 100.2 105.5 97 104.9 110.7 94.1 112.7 155.6 95.5 106.1 110.1 |

## Raw page results

| Measure | Old | New |
|---|---|---|
| Phone LCP, ms | 2500 2876 2812 2476 2684 2668 2420 2404 | 1952 1692 3168 2540 1816 1676 1736 1592 |
| Phone CLS | 0.397 0.397 0.367 0.397 0.397 0.396 0.397 0.397 | 0.067 0.067 0.037 0.067 0.054 0.067 0.067 0.067 |
| Desktop LCP, ms | 1908 1920 1980 1868 1852 1860 | 1304 1308 1328 1288 1264 1352 |
| Desktop CLS | 0.071 x 6 | 0.026 x 6 |
| Two photos, both visible, ms | 2846 2707 2710 2726 2787 2829 | 2598 2391 2371 2532 2585 2366 |
| One photo, visible, ms | 2429 2562 2377 2358 2524 2295 | 2355 2062 4336 2134 2160 2508 |
