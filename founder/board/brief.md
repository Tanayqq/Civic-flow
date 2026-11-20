# CivicFlow (Bengaluru pilot)

- What it is: a free, mobile-first web app that turns a photo of a civic problem into an evidence-backed, AI-drafted complaint (English/Kannada) routed to the right Bengaluru authority, which the citizen then files themselves on the official channel (assisted filing; no automatic submission).
- Who it is for: Bengaluru residents with smartphones who notice civic problems (garbage dumping, potholes, water leakage/sewage, broken streetlights, open manholes) and want them fixed but find official complaint channels confusing.
- What it sells, at what price: free to citizens. Core flow: in-app photo capture + GPS/map pin, AI category and severity suggestion the citizen confirms, authority identification (GBA City Corporations, BWSSB, BESCOM) with an explanation, a ready-to-file complaint package (copy/share, deep link to official channels such as BBMP Sahaaya), a CivicFlow ID, a private personal timeline and reminders, nearby-duplicate detection within 100 m. No business model or revenue plan exists yet.
- Where and how: Bengaluru only, delivered as a web app (React on Vercel, Node backend on Render, Neon Postgres/PostGIS). No launch or user acquisition has happened yet; it is pre-launch with phone testing in progress.
- Budget and constraints: solo student/indie founder, near-zero budget (free tiers). Hard rules: never claim a complaint was submitted or resolved unless officially confirmed; never scrape or automate government portals; never invent authority data. All authority records are still unverified, so production currently shows no authorities. DPDP Act 2023 privacy compliance, Kannada sign-off by a native speaker still pending.

## Extra context for the board
- Built so far: frontend + backend, auth, photo capture, location and map fallback, AI suggestions and drafting, evidence uploads, routing infrastructure, assisted filing handoff, landmark and nearby-case features, a privacy/trust page, data deletion. ~126 backend and ~68 frontend tests pass.
- Existing alternatives citizens already use: the official BBMP Sahaaya app/portal and helplines, BWSSB and BESCOM helplines, posting on X (Twitter) tagging officials, local RWA WhatsApp groups, and civic platforms such as Janaagraha's I Change My City.
- Success measures planned for the pilot: complaints prepared, % actually filed by the citizen, classification accuracy, routing correctness, median time from capture to ready-to-file.
- The founder wants a verdict on the project and to know what would make it better and make people actually use it.
