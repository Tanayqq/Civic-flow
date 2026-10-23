# Bengaluru outside-premises preflight — 22 October 2026

## Scope and current state

First slice: the existing five maintenance categories in Bengaluru. This is source preflight, not activation or an API integration. No production database, routing status or deployed channel is changed. Existing railway filing remains separate. Automated observations are not a human review and are never recorded under the citizen's name.

## What was actually observed

- GBA citizen entry: https://bbmp.gov.in/ redirected to https://bbmp.gov.in/home. Citizen e-Service Namma Bengaluru (Sahaaya 2.O) opened https://nammabengaluru.org.in/login. The page displays 1533 and links its official Play listing. Staff Sahaaya is listed separately. The alternate GBA host initially aborted; do not treat a single transport failure as a permanent outage.
- Sahaaya citizen login loaded. No account details were entered. Login, accepted categories, subcategories, uploads, acknowledgement and geographic acceptance remain unchecked.
- BWSSB https://bwssb.karnataka.gov.in/en lists Lodge Complaint, but https://bwssb.karnataka.gov.in/258/lodge-complaint/en rendered Central Stores with an EE(Central Stores) PDF. This destination fails content validation. Its announcements displayed Call center-1916 and Safa Mitra-14420; this is not verification of a category-specific scope. The older https://bwssb.gov.in/complaint timed out. CMS appears under Staff login and must not be substituted for citizen filing without evidence.
- BESCOM https://bescom.karnataka.gov.in/en publishes Register Online Complaint to http://bescompgrs.com/front/chats/onlineRegister. That destination displayed This domain has expired with a renewal advertisement. Reject it even though the official page links it. No personal data entered. No current helpline or streetlight maintenance scope established in this review.

These observations are recorded in routing-source-registry.json as audit-only sources; all claims remain disabled and unverified. A loaded official homepage or a successful HTTP response is insufficient.

## Additional public BWSSB form found

Following Add New Complaint from https://cms.bwssb.gov.in/module/complain/view/search_new_complaint opened https://cms.bwssb.gov.in/module/complain/new_complaint. This public form loads without sign-in. It shows Billing, Borewell, Sewerage, Water, Others and Waste Water Management (WWM). Consumer Name, Contact Number, Address, Category, Sub Category and complaint description are marked required; Email and RR Number have no required marker. Latitude and Longitude are present. Address and complaint description display restrictions on special characters. No file upload was visible in the inspected form. Do not promise photo attachment until a supported mechanism is established. View Complaint requires complaint number and CAPTCHA. No details entered or complaint submitted.

Screenshot outside the repository: bwssb-public-form-20261022.png. This records a browser observation, not a human review or successful submission. Under Sewerage the live form loaded: Sanitary Pipe Damage; Sanitary blockage; Manhole cover damage/missing; Manhole damage; Sanitary overflow; Manhole Overflow; illegal sanitary connection. These are observed form labels, not evidence that any unidentified cover is BWSSB-owned. Under Water the live form loaded: Contaminated water; Water Leakage; Low water pressure; No water Supply; Water pipe Damage; Water Tanker Requirement; Wastage of water; illegal Water Connection; Irregular Water Supply. Other category-dependent requirements still need inspection. The official staff CMS link must not be used as the citizen entry; the public form is a distinct candidate.

## Acceptance checks before any activation

1. Follow the citizen entry from the official publisher; inspect the final destination for expired/parked domains, staff-only login, wrong content, redirects and browser security warnings. Do not invent URL variants.
2. Inspect the actual authenticated form without submitting: exact category and subtype, geographic acceptance, account/ticket requirements, text restrictions, attachment size/type and reference-number expectations. Record unsupported fields explicitly.
3. Keep identity, intake scope and maintenance ownership separate. Obtain a human review only for the facts personally reviewed. No self-verification, invented reviewer or automatically promoted source.
4. Reuse the existing observable premises question. Public road does not establish municipal road ownership; nearby station does not establish railway land. Not sure preserves the draft. Metro, highway, airport, bus terminal and private compounds require separate evidence. Never ask anyone to approach a hazard.
5. Do not activate one utility for an entire category: streetlight failure versus supply fault; sewer chamber versus storm drain/cable chamber/excavation; public pipeline versus private plumbing. No blanket municipal fallback.
6. Before offering new channels, test eligibility by verified coverage/category/premises evidence, including outside Bengaluru, uncertain premises, changed answers and stale draft selections. The current identity-only citizen-choice directory filters active identity and category but does not establish geographic eligibility; do not add city channels to it without the necessary eligibility checks.
7. Test capture or imported photo through authenticated save, photo persistence, handoff, explicit channel choice, copy/open failure recovery and citizen-reported reference. Unknown ownership must not block draft saving or viewing choices. Viewing/opening/copying must never claim a submission.
8. Run targeted and full affected suites, review schema needs before migration, rehearse any migration separately, then deploy and inspect the actual authenticated mobile flow. Never use a real sample complaint to test government submission.

## Next concrete dependency

Sahaaya citizen sign-in must be completed on the official site by the account holder; do not request an OTP in chat or create an account using invented personal details. Then inspect its categories and required fields. BWSSB public CMS form needs category-dependent and human evidence review before it can be offered. BESCOM needs a working publisher-backed alternative.

## Local validation

The audit validator uses the Bengaluru calendar day (Asia/Kolkata), with a regression for the period when UTC is still the previous day and a rejection check for genuinely future audits. Audit sources and candidate claims remain runtime-disabled. No channel seed verification fields were promoted.
