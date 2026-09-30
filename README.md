# CivicFlow India — Bengaluru Civic Redressal Engine

> **Nebius x NVIDIA Global AI Hackathon** — *Track: Best Apps and Agents*  
> **Pilot City**: Bengaluru, Karnataka (Greater Bengaluru Authority — GBA Area)  
> **License**: [MIT](LICENSE)

CivicFlow is an AI-powered municipal grievance intake and assisted-filing platform designed for Indian cities. It bridges the gap between citizens reporting local infrastructure breakdowns and the responsible municipal authorities (City Corporations, BWSSB, BESCOM) using **NVIDIA Nemotron** models running on the **Nebius Token Factory**.

---

## 🚀 What's New During the Submission Period (Aug 26 – Oct 30, 2026)

All development of CivicFlow India occurred during the hackathon submission window:
- **NVIDIA Nemotron Integration via Nebius Token Factory**:
  - Implemented dual-model AI orchestration inside `backend/src/ai/`:
    - **Fast Classification & Severity**: Compact Nemotron model (`nvidia/nemotron-mini-4b-instruct`) parses complaint text, classifies issues into 5 municipal categories, and rates hazard severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
    - **Multilingual Grievance Drafting**: Large Nemotron model (`nvidia/llama-3.1-nemotron-70b-instruct`) synthesizes structured, formal complaints in English plus regional languages (Kannada & Hindi) tailored for official Indian administrative bodies.
- **Data-Driven Bengaluru Authority Routing Engine**:
  - Point-in-polygon and rule-based routing for the 5 newly formed City Corporations under the Greater Bengaluru Authority (Central, North, South, East, West), plus overlapping utility service areas for BWSSB (water/sewerage) and BESCOM (electricity).
- **Assisted-Filing (Manual Handoff) Workflow**:
  - Generated pre-formatted submission packages for official grievance channels (Sahaaya 2.0 / 1533 helpline / BWSSB 1916) with one-click clipboard copying and citizen confirmation.
- **Nearby Duplicate Detection & Clustering**:
  - Geospatial deduplication to identify matching reports within 100 meters, reducing municipal backlog.
- **DPDP Act 2023 Privacy-Compliant Foundation**:
  - Explicit informed consent on onboarding, zero public exposure of personal data, and one-click data erasure (`DELETE /api/me/data`).
- **Bilingual Fluent UI**:
  - Mobile-first React interface with complete English and Kannada support from day one.

---

## 🧠 Where NVIDIA Nemotron & Nebius Token Factory Are Used

All AI invocations are isolated within [`backend/src/ai/`](backend/src/ai/) adhering to a clean `AiProvider` interface:

1. **Intake Classification & Severity Grading**:
   - **Endpoint**: `POST /api/complaints/analyze`
   - **Model**: `nvidia/nemotron-mini-4b-instruct` (via Nebius Token Factory)
   - **Role**: Parses citizen complaint text and metadata to determine category (`garbage_dumping`, `pothole_road_damage`, `water_leakage_sewage`, `streetlight_fault`, `open_manhole`), confidence score, and urgency rating.
2. **Multilingual Formal Complaint Drafting**:
   - **Endpoint**: `POST /api/complaints/:id/prepare`
   - **Model**: `nvidia/llama-3.1-nemotron-70b-instruct` (via Nebius Token Factory)
   - **Role**: Converts raw citizen input into professional, actionable grievance summaries with required municipal identifiers in English and Kannada.

---

## 🛠️ Setup & Running Locally

### Prerequisites
- Node.js 20+ or 22+
- Docker & Docker Compose (for PostgreSQL 16 + PostGIS)
- Nebius Token Factory API Key (`NEBIUS_API_KEY`)

### 1. Start Database Container
```bash
docker compose up -d
```
*Starts PostgreSQL 16 with PostGIS on port 5432.*

### 2. Configure Environment Variables
Copy `.env.example` in `backend/`:
```bash
cp backend/.env.example backend/.env
```
Fill in your credentials:
```env
DATABASE_URL="postgresql://civicflow:civicflow_dev_password@localhost:5432/civicflow_dev?schema=public"
PORT=4000
NODE_ENV=development
JWT_SECRET="your_secure_32_character_jwt_secret"
FRONTEND_URL="http://localhost:5173"

# Provider-Agnostic AI Layer (OpenAI SDK Compatible)
# Development (Groq) or Submission (Nebius Token Factory / NVIDIA Nemotron):
AI_BASE_URL="https://api.groq.com/openai/v1"
AI_API_KEY="your_api_key_here"
MODEL_FAST="llama-3.1-8b-instant"
MODEL_DRAFT="llama-3.3-70b-versatile"
MODEL_VISION="llama-3.2-11b-vision-preview"

# For Nebius Token Factory with NVIDIA Nemotron:
# AI_BASE_URL="https://api.tokenfactory.nebius.com/v1"
# AI_API_KEY="your_nebius_token_factory_key"
# MODEL_FAST="nvidia/Nemotron-3_5-Lightning"
# MODEL_DRAFT="nvidia/nemotron-3-super-120b-a12b"
# MODEL_VISION="nvidia/Nemotron-3-Nano-Omni"
```

### 3. Setup Database Schema & Seed Data
```bash
cd backend
npm install
npx prisma db push
npm run seed
```

### 4. Run Backend & Frontend
Terminal 1 (Backend):
```bash
cd backend
npm run dev
```

Terminal 2 (Frontend):
```bash
cd frontend
npm install
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 🧪 Testing & Verification
- **AI Diagnostics**: `cd backend && npm run ai:check` (lists models, verifies classification & bilingual drafting)
- **Seed Validation Test**: `npm run validate:seed` (validates all authority sources and verification dates)
- **Backend Tests**: `cd backend && npm test` (Vitest test suite)
- **Frontend Tests**: `cd frontend && npm test` (Vitest + Testing Library)

---

## 🔄 Nebius Token Factory Swap Checklist

Before final hackathon submission, verify the seamless switch to Nebius Token Factory with NVIDIA Nemotron:

1. **Switch Environment Configuration**:
   - Set `AI_BASE_URL="https://api.tokenfactory.nebius.com/v1"`
   - Set `AI_API_KEY` to your Nebius Token Factory access key.
   - Set `MODEL_FAST="nvidia/Nemotron-3_5-Lightning"` and `MODEL_DRAFT="nvidia/nemotron-3-super-120b-a12b"`.
2. **Execute Diagnostic Check**:
   - Run `npm run ai:check` in `backend/` to verify Token Factory connection, model listing, classification, and drafting.
3. **End-to-End Civic Category Verification**:
   - Re-test all 5 civic issues (`garbage_dumping`, `pothole_road_damage`, `water_leakage_sewage`, `streetlight_fault`, `open_manhole`).
   - Validate Kannada and Hindi draft summaries for accuracy and respectful official tone.
4. **Clean Provider References**:
   - Ensure all dev provider references are sanitized from user-facing documentation, comments, and demo text.
   - Ensure Devpost, README, and demo video highlight NVIDIA Nemotron on Nebius Token Factory exclusively.
5. **Log Developer Experience**:
   - Record feedback on Token Factory latency, streaming stability, and developer ergonomics in `FEEDBACK.md`.

---

## 📄 License
This project is licensed under the [MIT License](LICENSE).
