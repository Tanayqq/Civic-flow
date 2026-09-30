# MVP Checklist (acceptance criteria)

## Citizen
- [ ] Register/login: given valid credentials, when submitted, then session starts; invalid → clear error
- [ ] Capture: given permissions granted, when capturing, then photo + 2s clip + GPS stored
- [ ] Permission denied: given camera/location denied, then fallback (upload + map pin) offered and flagged "not live-captured"
- [ ] Review AI result: low confidence → citizen must choose the category
- [ ] Confirm location & authority; can override with reason
- [ ] Prepare & hand off: copy text, share evidence, open official channel
- [ ] "I've filed it" sets FILED_BY_CITIZEN, never SUBMITTED
- [ ] View reports; delete my data

## Evidence
- [ ] Server hash stored and re-verifiable; invalid files rejected; retry upload works; private storage

## AI
- [ ] 5 categories + Other/unclear; confidence, description (EN/KN), severity
- [ ] Meets pre-set accuracy thresholds on the test set

## Authority
- [ ] Bengaluru seed data with source + verification_date
- [ ] Corporation/ward mapping; BWSSB/BESCOM service areas; MANUAL_CHECK path
- [ ] ManualHandoffAdapter; MockAdapter; (OfficialApiAdapter only if permitted)

## Status
- [ ] Only verified statuses shown; citizen-reported labelled; reminders work

## Quality
- [ ] Permissions, poor network, upload retry, idempotent submit
- [ ] Security testing; DPDP privacy review; accessibility; mobile; E2E
