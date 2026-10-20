# 24 — Assisted Filing: "Copy, open, paste, submit" Implementation Plan

Add to the repo as `docs/24_ASSISTED_FILING_IMPLEMENTATION_PLAN.md`.

## 1. Goal

When no approved API exists, the citizen should be able to file in seconds:

1. CivicFlow drafts the complaint.
2. The citizen taps the authority or channel shown on the result.
3. CivicFlow copies the complaint text and opens the official channel in one tap.
4. The citizen pastes the text, attaches the photo, and presses submit on the official site or app.
5. They come back, tap "I've filed it", and optionally enter the reference number.

CivicFlow never fills in or submits the official form. The citizen does the final step, so the state never says "Submitted".

## 2. Rules (from AGENTS.md, restated for this feature)

- No automation of government portals: no scraping, no headless browser, no auto-fill, no auto-submit, no iframe embedding of the official form.
- Show "Open official channel" or a helpline button only when that channel record is VERIFIED in production (real URL, reviewer name, date, evidence reference). Never hard-code URLs or numbers.
- No automatic municipal fallback. If no verified channel fits the case, the result is NEEDS_MANUAL_CHECK: the draft is kept, and the citizen may choose among verified channels, labelled "your choice, not confirmed by CivicFlow".
- Wording follows the result type:
  - CONFIRMED_AUTHORITY: "Responsible authority: X" (needs verified ownership)
  - OFFICIAL_INTAKE_CHANNEL: "File with X, which assigns it to the right department" (needs verified intake scope)
  - NEEDS_MANUAL_CHECK: "We could not confirm where this goes. Choose where to file."
- States: DRAFT, READY_TO_FILE, FILED_BY_CITIZEN. A reference number is labelled "reported by you".

## 3. Screens and interactions

### 3.1 Result screen (after the draft)
- Authority/channel card showing the result type wording above, the channel name, and a short "why" line.
- Primary button: **Copy and open [channel name]** (one tap). Secondary buttons: **Copy only**, **Save/share photo**.
- If the channel has no verified URL: no link button; show plain-text steps instead ("Open the Namma Bengaluru (Sahaaya 2.0) app, start a new complaint, paste the text").

### 3.2 One-tap "Copy and open"
1. On click, copy the text to the clipboard (Clipboard API, with a fallback to a selectable text box and a "Select all" button if the browser blocks it).
2. Show a short confirmation: "Copied. Paste it in the complaint box."
3. Open the channel in a new tab (`window.open` from the same click so popup blockers allow it). If blocked, show an "Open" link.
4. Mark the complaint READY_TO_FILE (if not already) and log a `handoff_opened` event (no personal data).

### 3.3 Photo
- On phones, use the Web Share API (`navigator.share` with the processed photo file) so the citizen can send it to the app or save it.
- Where unsupported: a **Save photo** button (download of the resized JPEG).
- Remind the citizen that the official channel may ask them to attach the photo themselves.

### 3.4 Coming back
- When the tab regains focus (`visibilitychange`) after an open, show a bottom sheet: "Did you file it?" with **Yes, I filed it** and **Not yet**. On "Yes", set FILED_BY_CITIZEN and show an optional reference number box (labelled "reported by you").
- The draft and state are saved server-side, so a phone reload while the citizen is in another app loses nothing.
- Offer a 7-day reminder ("Check your complaint or escalate").

## 4. Channel types and what "open" means

| Channel method | Button | Notes |
|---|---|---|
| web form / portal | Copy and open (link) | Needs verified URL |
| mobile app (e.g. Sahaaya) | Copy, then plain-text steps | No link until a link that opens the app is verified |
| phone helpline | Call button (`tel:`) plus a 2-3 sentence "read this out" summary | Number only if seen on an official page |
| email | `mailto:` with subject and body prefilled | Only a verified official address; the citizen presses send |
| WhatsApp | Link with prefilled text | Only an officially published number |

## 5. The complaint package (what gets copied)

Plain text, built on the backend from the confirmed fields, in the language the citizen chooses (English or Kannada):

- Issue category in the channel's own wording (taken from the verified `exact_category_label`, never invented)
- Neutral description (only the citizen's facts, per the drafting rules)
- Location: address text if known, coordinates, accuracy, and a map link built from the confirmed coordinates
- Date and time of capture
- CivicFlow ID (for the citizen's own reference)
- A line saying a photo is available and will be attached by the citizen

Provide a **short version** if the channel has a `max_chars` value set; leave it unset when unknown (do not invent limits). Use no first-person wording, per the draft rules.

## 6. Data and API changes

- Channel record fields needed (new migration, no edits to applied ones): `max_chars` (nullable), `instructions_en`, `instructions_kn`, `method` (already present), and the evidence/verification fields from the verification policy.
- `GET /api/complaints/:id/handoff?channelId=...`: returns the package text (full and short), the channel display info, and which buttons are allowed (URL present, VERIFIED in production).
- `POST /api/complaints/:id/handoff-opened`: logs the open event, sets READY_TO_FILE. Idempotent.
- `POST /api/complaints/:id/mark-filed` (exists): sets FILED_BY_CITIZEN, requires the citizen's confirmation.
- `POST /api/complaints/:id/reference` (exists): stores the reference number as "reported by you".
- All endpoints require login, the CSRF header, and verify the complaint belongs to the user.

## 7. Edge cases

- Clipboard blocked or unsupported: show a selectable text area and a manual copy instruction.
- Popup blocked: show an "Open [channel]" link.
- The official site is down or the link breaks: show "Open official channel" only from verified records, and add a "Report a problem with this link" action that logs the channel ID for the owner to re-verify.
- The citizen never returns: the complaint stays READY_TO_FILE. Send nothing; offer the reminder only if they opted in.
- Very long text: use the short version, with a note that details are in the photo.
- Offline: the copy still works from the loaded page; API calls queue or show a retry.
- Kannada text: make sure the clipboard text keeps its Unicode characters correctly.

## 8. Out of scope

Pre-filling official forms, scraping, deep-linking inside government apps without documented links, iframe embedding, anything that submits on the citizen's behalf, and showing official status without a verified source.

## 9. Acceptance criteria

- Given a verified web channel, when the citizen taps "Copy and open", then the text is on the clipboard, the channel opens in a new tab, and the state is READY_TO_FILE.
- Given an unverified channel in production, then no link or phone button appears and plain-text instructions show.
- Given NEEDS_MANUAL_CHECK, then the draft is kept, no authority is named as responsible, and the citizen can choose a verified channel labelled as their choice.
- Given the citizen returns and confirms, then the state is FILED_BY_CITIZEN, never SUBMITTED, and a reference number is shown as "reported by you".
- Given the clipboard is blocked, then a selectable text box appears.
- The copied text contains no first-person wording, no invented facts, and no hard-coded URL or phone number.

## 10. Tasks and order

1. Handoff package builder on the backend, with tests (text templates, short version, language, location link).
2. Channel instructions and `max_chars` fields (new migration), with validator rules.
3. Handoff endpoints, with ownership and CSRF checks.
4. Result screen: authority card, "Copy and open", fallback text box, photo share/save.
5. Return prompt (`visibilitychange`), mark-filed, reference number, reminder opt-in.
6. Wording gates per result type, verified-only buttons, demo banner for SAMPLE data outside production.
7. English and Kannada strings (Kannada needs a native-speaker review).
8. Tests, then a real-phone test on Android and iPhone.

Steps 1 to 8 can be built with sample data now. Real buttons stay hidden in production until the channel is verified.

## 11. Simple metrics (no personal data)

Count handoffs opened, "I've filed it" confirmations, and reference numbers entered, per channel. A big gap between opened and filed suggests the official site is hard to use, which is the signal to improve the instructions.

## 12. Prompt for the coding agent

```
Read AGENTS.md and docs/24_ASSISTED_FILING_IMPLEMENTATION_PLAN.md first. Implement the assisted filing handoff. Do not automate any government portal. Do not invent URLs, phone numbers, category names or limits. Use NEW migrations only. Do not add dependencies without asking me. Do not commit or push.

1. Backend: build the handoff package (full and short text, English or Kannada, neutral voice, only confirmed facts, map link from confirmed coordinates, CivicFlow ID, photo note). Add GET /api/complaints/:id/handoff and POST /api/complaints/:id/handoff-opened (idempotent). All endpoints require login, CSRF header and ownership checks.
2. New migration: nullable max_chars, instructions_en and instructions_kn on the channel record. Update the validator and seed types. Do not fill in any values.
3. Frontend result screen: authority/channel card with wording per resolution type, a primary "Copy and open" button (clipboard with a selectable-text fallback, then open in a new tab from the same click), "Copy only", and a photo "Share" (Web Share API) with a "Save photo" fallback. Hide link and phone buttons unless the channel has a URL/number and, in production, is VERIFIED. Otherwise show plain-text instructions.
4. Return flow: on tab refocus after opening, ask "Did you file it?"; on yes set FILED_BY_CITIZEN and offer an optional reference number labelled "reported by you". Never show "Submitted". Persist the state server-side. Add an optional 7-day reminder opt-in.
5. NEEDS_MANUAL_CHECK: keep the draft, name no responsible authority, let the citizen choose among verified channels labelled "your choice, not confirmed by CivicFlow".
6. All text in English and Kannada (add a TODO for native-speaker review).
7. Tests for each acceptance criterion in the plan, including no hard-coded URLs or numbers, hidden buttons for unverified channels in production, clipboard fallback, state transitions, and no first-person wording in the copied text.
Run tsc and all tests and report what changed and anything you could not do.
```
