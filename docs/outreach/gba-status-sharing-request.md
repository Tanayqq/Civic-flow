# Request to the Greater Bengaluru Authority: complaint status sharing

Draft letter. Replace everything in [square brackets] before sending.
Find the recipient's name, designation and official address from an official GBA or corporation page; do not guess them.
Attach the latest outcome report (`npm run report:outcomes -- --html outcome-report.html`, run against production).

---

To,
[Name], [Designation, e.g. the officer in charge of IT / the Sahaaya grievance system]
Greater Bengaluru Authority
[Official address from the GBA website]

Date: [DD Month YYYY]

**Subject: Request for read-only complaint status sharing with CivicFlow, a citizen tool that prepares correctly routed complaints for citizens to file through official GBA channels**

Respected Sir/Madam,

I am writing on behalf of CivicFlow, a free web application that helps Bengaluru citizens report civic issues to the correct office. We would like to request a simple, read-only way to show citizens the official status of complaints they have filed with the GBA.

**What CivicFlow does today**

- A citizen takes a photo of the issue and pins its exact location. CivicFlow identifies the GBA ward and city corporation using the GBA ward boundaries, and suggests the responsible department based on the GBA Act and the BWSSB Act.
- It prepares a clear complaint with the issue type, description, map link, ward, landmark and photo, in English or Kannada.
- The citizen then files it themselves through the official channel, currently helpline 1533 (or 1916 for BWSSB). CivicFlow never files on anyone's behalf, never automates or scrapes any government system, and never shows a complaint as "submitted" or "resolved" unless the citizen or an official source confirms it.
- After filing, the citizen can record the official reference number and their own observations ("still there", "fixed"), clearly labelled as citizen-reported.

**What we are asking for**

A read-only status lookup: given a complaint reference number that the citizen has entered, return its current official status (for example registered, assigned, in progress, closed) and the date of the last update. Nothing more.

This could be:

1. a simple API endpoint for status lookup by reference number, or
2. a regular export of reference number, status and last-updated date, with no personal details, or
3. any other method the GBA prefers.

CivicFlow would show this status to the citizen, clearly marked as coming from the GBA.

**Safeguards we commit to**

- We would request status only for reference numbers entered by the citizen who filed the complaint.
- We do not need, and will not store, the complainant's name, phone number or any other personal details from GBA systems.
- We will follow the Digital Personal Data Protection Act, 2023, any data-sharing terms the GBA sets, and any rate limits you specify.
- Access can be revoked at any time.

**How this helps the GBA**

- Complaints arrive with the correct ward, corporation, issue type, exact location and a photo, which should reduce misrouted and incomplete complaints.
- Citizens can see real progress, which reduces repeat complaints and follow-up calls to 1533.
- The aggregate outcome data CivicFlow collects (attached) can help the GBA see where citizens report issues as still unresolved. We are happy to share it regularly.

**Proposed next step**

We would be grateful for a short meeting with the relevant team to discuss this, starting as a pilot in one city corporation if that is easier. I have attached our current outcome report, a summary of how CivicFlow decides who is responsible, and [screenshots / a link to the app].

Thank you for your time and for the work of the GBA in improving civic services in Bengaluru.

Yours faithfully,

[Your name]
[Role, e.g. Founder, CivicFlow]
[Phone] · [Email]
[Website: https://civic-flow-wheat.vercel.app]

**Attachments**

1. CivicFlow outcome report, [date] (citizen-reported, aggregate counts only)
2. How CivicFlow routes complaints: a short summary based on `docs/46_ROUTING_VERIFICATION.md`
3. [Screenshots of the filing and tracking screens]
