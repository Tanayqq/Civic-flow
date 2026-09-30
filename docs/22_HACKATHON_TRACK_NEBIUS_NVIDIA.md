# Nebius x NVIDIA Hackathon Track — CivicFlow India

> **Event**: Nebius x NVIDIA Global AI Hackathon (Devpost)  
> **Track**: Best Apps and Agents  
> **Submission Deadline**: October 30, 2026, 10:30 PM IST (1:00 PM EDT / 17:00 UTC)  
> **Submission Period**: August 26, 2026 – October 30, 2026

---

## 1. Hackathon MVP Scope

### Priority Focus (Must-Have for Demo)
1. **Intake**:
   - Citizen text complaint input.
   - Optional photo attachment.
   - Geolocation capture (live GPS coordinate with fallback map pin).
2. **NVIDIA Nemotron via Nebius Token Factory**:
   - **Fast Classification & Severity**: Compact Nemotron model (`nvidia/nemotron-mini-4b-instruct`) parses input, assigns one of the 5 municipal categories, and rates hazard severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
   - **Multilingual Drafting**: Large Nemotron model (`nvidia/llama-3.1-nemotron-70b-instruct`) synthesizes formal, actionable complaints in English and Kannada (with Hindi support).
   - If vision-capable NVIDIA model is enabled on Token Factory, use for photo analysis; otherwise photo is attached as evidence.
3. **Bengaluru Pilot Authority Routing**:
   - Resolves responsible local body (5 City Corporations under GBA) and utility (BWSSB, BESCOM).
   - Assisted filing (manual handoff screen) with pre-formatted complaint text and official channel links (Sahaaya 2.0 / 1533 / 1916).
4. **Duplicate Grouping**:
   - Geospatial detection of nearby similar issues within 100 meters using PostGIS.
5. **Clean Status View**:
   - Honest status timeline showing verified vs citizen-reported progress without fabricating state transitions.
6. **Pre-Seeded Demo**:
   - Deployable live instance with pre-seeded Bengaluru complaints for instant judge review.

### Deferred (Post-Hackathon Scope)
- Automated two-way status synchronization with government internal databases.
- Multi-tier administrative role management.
- Paid SMS OTP phone authentication (stick to email/session auth for demo).

---

## 2. Week-by-Week Schedule to October 30, 2026

```
[Oct 1 - Oct 7]    Week 1: Nebius Token Factory & NVIDIA Nemotron Integration
[Oct 8 - Oct 14]   Week 2: Duplicate Grouping & Assisted Filing Workflow Polish
[Oct 15 - Oct 21]  Week 3: Cloud Deployment, Live Demo URL & Seeding
[Oct 22 - Oct 28]  Week 4: Video Demo (3-min YouTube) & Devpost Story
[Oct 29 - Oct 30]  Final: Submission Verification & Buffer (Deadline: Oct 30, 10:30pm IST)
```

### Detailed Milestones:
- **Week 1 (Oct 1 – Oct 7): AI Engine Implementation**
  - Implement `/backend/src/ai/` module integrating Nebius Token Factory REST API.
  - Wire Nemotron Mini for category classification and severity score.
  - Wire Nemotron 70B for bilingual grievance drafting in English & Kannada.
  - Create integration test suite verifying structured JSON responses.
  - Record initial observations in `FEEDBACK.md`.

- **Week 2 (Oct 8 – Oct 14): Deduplication & Handoff Polish**
  - Build `GET /api/complaints/duplicates` using PostGIS `ST_DWithin` spatial query (100m radius).
  - Polish the manual handoff screen: one-click copy, direct links to Sahaaya portal & helpline.
  - Ensure UI handles slow networks and offline fallbacks gracefully.

- **Week 3 (Oct 15 – Oct 21): Deployment & Live Demo Seeding**
  - Deploy backend + frontend to cloud platform (e.g. Render, Railway, or Fly.io) with managed PostgreSQL/PostGIS.
  - Execute automated demo seed script creating realistic sample complaints across Bengaluru (Indiranagar, Koramangala, Whitefield, MG Road).
  - Verify live demo URL requires no user setup for judges to test immediately.
  - Update `FEEDBACK.md` with cloud latency and streaming throughput benchmarks.

- **Week 4 (Oct 22 – Oct 28): Media Production & Documentation**
  - Record 3-minute video walkthrough (citizen flow -> Nemotron classification -> bilingual draft -> authority routing -> assisted filing).
  - Draft Devpost submission text covering: inspiration, what it does, how we built it with Nebius & NVIDIA, challenges, and future roadmap.
  - Polish `README.md` and verify all setup steps work on clean machines.

- **Final Stretch (Oct 29 – Oct 30): Freeze & Submit**
  - Verify public GitHub repository accessibility.
  - Confirm video is uploaded to YouTube (unlisted/public) and embedded on Devpost.
  - Submit on Devpost ahead of the 10:30 PM IST deadline.

---

## 3. Submission Checklist

- [ ] **Public GitHub Repository**: Repository is public and accessible.
- [ ] **MIT License**: `LICENSE` file present at root.
- [ ] **README**: Contains setup steps, explicit mention of Nebius Token Factory and NVIDIA Nemotron, and "What's new during submission period".
- [ ] **AI Module Isolation**: All AI calls located in `/backend/src/ai/` with keys strictly in `.env`.
- [ ] **FEEDBACK.md**: Detailed log of experiences and developer feedback with Nebius and NVIDIA tools.
- [ ] **Live Demo URL**: Accessible, pre-seeded with sample complaints.
- [ ] **3-Minute Video**: Clear demonstration video uploaded to YouTube.
- [ ] **Devpost Submission**: Complete submission text submitted before October 30, 2026, 10:30 PM IST.

---

## 4. Model Swap Checklist (Dev -> Nebius Token Factory)

To ensure seamless continuous development, development proceeds using OpenAI SDK against Groq endpoints, and then transitions to Nebius Token Factory with NVIDIA Nemotron via configuration only:

- [ ] **Environment Variable Switch**:
  - Update `.env`:
    ```env
    AI_BASE_URL=https://api.tokenfactory.nebius.com/v1/
    AI_API_KEY=your_nebius_token_factory_key
    MODEL_FAST=nvidia/Nemotron-3_5-Lightning
    MODEL_DRAFT=nvidia/nemotron-3-super-120b-a12b
    MODEL_VISION=nvidia/Nemotron-3-Nano-Omni
    ```
- [ ] **Run Diagnostic Script**:
  - Execute `npm run ai:check` to list available models on Token Factory and verify one fast classification and one drafting call.
- [ ] **End-to-End Issue Retesting**:
  - Test all 5 civic categories (`garbage_dumping`, `pothole_road_damage`, `water_leakage_sewage`, `streetlight_fault`, `open_manhole`) end-to-end.
- [ ] **Prompt Tuning & Bilingual Quality**:
  - Tune prompts in `/backend/src/ai/prompts/` if needed for Nemotron output format.
  - Verify Kannada and Hindi draft summaries for grammatical correctness and tone.
- [ ] **Sanitization of Dev Provider References**:
  - Remove any references to Groq from code, README, comments, and demo text.
  - Ensure README, Devpost submission, and demo video highlight NVIDIA Nemotron on Nebius Token Factory exclusively.
- [ ] **Document Feedback**:
  - Record latency, token generation speed, and API developer experience notes in `FEEDBACK.md`.

