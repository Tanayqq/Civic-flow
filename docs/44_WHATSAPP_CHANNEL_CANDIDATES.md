# 44 — WhatsApp one-tap filing: candidate numbers across India

Researched 2026-11-20. **None of these is verified.** Every number below comes from news or third-party directories, not from the agency's own page. AGENTS.md forbids invented authority data, so none is in `/authority-data` yet. Production shows a WhatsApp channel only after a human verifies it (see "How to verify").

## How it works in the app

- A channel with `method: "whatsapp"` and `endpoint_ref: "https://wa.me/<country code + number>"` (no `?text`) becomes a one-tap button. It opens the citizen's WhatsApp to that official number with the complaint typed in. The citizen attaches the photo and presses Send. CivicFlow never sends anything.
- The backend accepts it only if the number equals `helpline_displayed` (the number as printed on the checked official page) and identity is VERIFIED with reviewer, date and screenshot.
- Region: set `directory_region` (for example `"Chennai"`, `"Tamil Nadu"`). The citizen picks their region on the handoff screen, so this works for any city in India without map boundaries.

## Candidates

| Region | Agency | Number | What for | Source (not official) | Problems |
| --- | --- | --- | --- | --- | --- |
| Chennai | Greater Chennai Corporation | +91 94999 33644 | Civic complaints, "Hi" chatbot, EN/Tamil | [DT Next](https://www.dtnext.in/news/chennai/now-register-complaints-with-greater-chennai-corporation-on-whatsapp), [DT Next chatbot](https://www.dtnext.in/news/chennai/gcc-launches-whatsapp-chatbot-to-offer-hassle-free-service-info-to-city-residents-844512) | Another DT Next article gives 94450 61913; [taxlekka](https://taxlekka.com/chennai-corporation-whatsapp-number/) says not operational |
| Tamil Nadu | TNPDCL (electricity) | +91 94987 94987 | Power outage chatbot, 24x7 | [DT Next](https://www.dtnext.in/news/tamilnadu/tneb-launches-24x7-whatsapp-chatbot-for-power-plaints), [Live Chennai](https://www.livechennai.com/detailnews.asp?newsid=72220) | Older guides list 94458 50811 |
| Kerala | KSEB (electricity) | +91 94960 01912 | Power complaints | [Bajaj Finserv guide](https://www.bajajfinserv.in/kseb-electricity-helpline-number) | Third-party guide only |
| Delhi (BSES Rajdhani area) | BSES Rajdhani | +91 88009 19123 | Power complaints | search summary of a third-party guide | Only BRPL areas; TPDDL not found |
| Bengaluru | BWSSB (water) | +91 87622 28888 | Water and sewage complaints | [Deccan Herald 2023](https://www.deccanherald.com/india/karnataka/bengaluru/helplines-to-call-during-the-rains-1236107.html), [indiacustomercare](https://www.indiacustomercare.com/bangalore-water-supply-and-sewerage-board-bwssb) | Another DH article lists the same number for BESCOM |
| Hyderabad (Malkajgiri) | Malkajgiri Municipal Corporation | +91 90634 21300 | Garbage, bins, green waste, photo + location | [Telangana Today, Mar 2026](https://telanganatoday.com/malkajgiri-municipal-corporation-launches-whatsapp-number-for-complaints) | Check boundaries after GHMC split |
| Chandigarh | Municipal Corporation Chandigarh | +91 99157 62917 | Streetlights, with photo + location | [The Tribune](https://www.tribuneindia.com/news/chandigarh/chandigarh-mc-urges-residents-to-send-complaints-via-whatsapp/) | News only |
| Nagpur | Nagpur Municipal Corporation | +91 70607 31408 | Complaints to the Commissioner | [The Live Nagpur, Mar 2026](https://thelivenagpur.com/2026/03/24/nmc-launches-whatsapp-facility-for-direct-complaints-to-commissioner/) | Commissioner line, may not suit routine issues |
| Surat | Surat Municipal Corporation | +91 63599 30020 | Complaint registration | [indiacustomercare](https://www.indiacustomercare.com/surat-municipal-corporation-contact-no) | Directory only |
| Coimbatore | Coimbatore City Municipal Corporation | +91 81900 00200 | Complaints | [indiacustomercare](https://www.indiacustomercare.com/coimbatore-municipal-corporation-contact-no) | Directory only |
| Rohtak | Rohtak grievance chatbot | +91 80080 01798 | Public grievances | [The Tribune](https://www.tribuneindia.com/news/haryana/khattar-unveils-digital-platforms-for-public-grievances-in-rohtak/amp) | Check who runs it |

Not included: Cyberabad 90634 21347 (open only 30 Sept to 7 Oct 2026). Not found: BBMP/GBA, BESCOM (own number unclear), Mumbai BMC, Pune PMC, Delhi MCD (chatbot only proposed), GHMC.

## How to verify one (about 10 minutes each)

1. Find the number on the agency's **own** website, official X account or a government press release. A news story is not enough.
2. Screenshot that page and save it with the other evidence files.
3. Send "Hi" from your own WhatsApp to check it is a live business account of that agency.
4. Add the authority and channel to `authority-data/municipal-intake-catalog.json` using the template below, with your name as `reviewer` and today's date.
5. Run `npm run validate:seed`, then load the catalog.

## Channel template

```json
{
  "channel_id": "chan-<agency>-whatsapp",
  "authority_id": "auth-<agency>-directory",
  "method": "whatsapp",
  "endpoint_ref": "https://wa.me/91XXXXXXXXXX",
  "helpline_displayed": "+91 XXXXX XXXXX",
  "official_url_checked": "https://<official page that shows the number>",
  "page_loaded_ok": true,
  "directory_region": "<City or State>",
  "supported_issue_types": ["garbage_dumping"],
  "active": true,
  "identity_status": "VERIFIED",
  "intake_scope_status": "NOT_ESTABLISHED",
  "ownership_status": "NOT_ESTABLISHED",
  "verification_status": "VERIFIED",
  "source": "https://<official page that shows the number>",
  "verification_date": "YYYY-MM-DD",
  "verified_by": "<your name>",
  "reviewer": "<your name>",
  "date_checked": "YYYY-MM-DD",
  "evidence_ref": "<screenshot file name>",
  "link_checked_at": "YYYY-MM-DD",
  "permission_note": "Official WhatsApp intake chosen by the citizen. CivicFlow opens a draft; the citizen sends it.",
  "instructions_en": "This opens WhatsApp to the official number with your complaint typed in. Attach your photo, check the text and press Send yourself. Return here with any reference number they give you.",
  "instructions_kn": "<native-speaker reviewed Kannada>",
  "exact_category_label": null, "max_chars": null, "coverage_statement": null, "ownership_statement": null, "notes": null
}
```
