# 49 — National complaint channels: research

Researched 2026-12-28 from public pages only. Nothing was submitted and no account was used.
**No channel here is verified for the app.** Nothing was added to `/authority-data`. Each needs a human check (identity, accepted categories, date, screenshot) under AGENTS.md first.

| Channel | Covers | What an official source says | Not established | Verdict |
| --- | --- | --- | --- | --- |
| CPGRAMS | All India | [About page](https://pgportal.gov.in/Home/AboutUs): takes grievances against "any Government organization in the country". [FAQ 12](https://pgportal.gov.in/Home/Faq): all state grievances are sent to the state concerned. | Whether each state passes municipal issues on; category names | Best national fallback |
| Rajmargyatra app | National highways | [NHAI's Play listing](https://play.google.com/store/apps/details?id=com.nhai.rajmargyatra): lodge and track complaints about road conditions | Which road a pin is on. A [news report](https://deshgujarat.com/2025/07/15/toll-free-helpline-mobile-apps-portal-among-nhais-grievance-redressal-platforms/) says only people currently on the highway can report | Good for highways |
| 1033 | National highways | [PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2265867): 24x7; accidents, breakdowns, debris, fallen trees, stray cattle, toll issues | Potholes: named only in news reports, not in the official text read | Hazards only |
| Swachhata-MoHUA app | Urban India | [Play listing](https://play.google.com/store/apps/details?id=com.ichangemycity.swachhbharat): garbage dump, missed vehicle, dustbins, sweeping, dead animals, public toilets; helpline 1969 | Which cities act on it; recent reviews report failures | Candidate for garbage |
| RailMadad | Railway stations | Already recorded, identity only: docs 33 and 41 | Accepted categories, asset owner | Existing |
| iPGRS / 1902 | Karnataka | [Portal](https://ipgrs.karnataka.gov.in/): state grievances; shows 1533 beside "BBMP" | Municipal categories | State fallback |
| Meri Sadak app | Rural roads | Official pages did not load | Everything | On hold |

## Bengaluru

- `comm@bbmp.gov.in` is printed as "Email us" on the [GBA home page](https://bbmp.gov.in/home). The page does not say complaints are accepted there.
- The same page links the Sahaaya 2.0 and "Fix Pothole" apps.
- `bncc.chaarvi.in` presents itself as the Bengaluru North City Corporation site and shows a complaint form with no visible login. **Do not use it yet:** it is not a government domain, the GBA home page does not link to it, and parts are unfinished. It asks for name and phone number, so confirm it with GBA or 1533 first.

## Constraints

- CPGRAMS does not act on grievances sent by email, and no public API for private apps was found.
- The FAQ says a closed CPGRAMS grievance cannot be reopened; the home page offers an appeal after a "Poor" rating.
- A pin alone cannot prove a road is a national highway. The citizen must confirm it.

## Human check for each channel

1. Open the official page or app yourself. Sign in only with your own account, and do not submit a test complaint.
2. Note the exact category names, required fields and photo limits.
3. Save a screenshot outside the repository.
4. Record the channel with reviewer and date, using the docs/34 evidence model.
