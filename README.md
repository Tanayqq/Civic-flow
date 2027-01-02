# CivicFlow India — Bengaluru Civic Redressal Engine

> **Pilot City**: Bengaluru, Karnataka (Greater Bengaluru Authority — GBA Area)  
> **License**: [MIT](LICENSE)

CivicFlow is an AI-powered municipal grievance intake and assisted-filing platform designed for Indian cities. It bridges the gap between citizens reporting local infrastructure breakdowns and the responsible municipal authorities (City Corporations, BWSSB, BESCOM) using provider-agnostic LLM orchestration.

---

## 🚀 Key Features & Capabilities

- **Provider-Agnostic AI Grievance Intelligence**:
  - Dual-model AI orchestration inside `backend/src/ai/`:
    - **Fast Classification & Severity**: Compact fast model parses complaint text, classifies issues into 5 municipal categories, and rates hazard severity (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`).
    - **Multilingual Grievance Drafting**: Capable drafting model synthesizes structured, formal complaints in English plus regional languages (Kannada & Hindi) tailored for official Indian administrative bodies.
- **Data-Driven Bengaluru Authority Routing Engine**:
  - Point-in-polygon and rule-based routing for the 5 newly formed City Corporations under the Greater Bengaluru Authority (Central, North, South, East, West), plus overlapping utility service areas for BWSSB (water/sewerage) and BESCOM (electricity).
- **Assisted-Filing (Manual Handoff) Workflow**:
  - Generates pre-formatted submission packages for official grievance channels with one-click clipboard copying and citizen confirmation.
- **Nearby Duplicate Detection & Clustering**:
  - Geospatial deduplication to identify matching reports within 100 meters, reducing municipal backlog.
- **DPDP Act 2023 Privacy-Compliant Foundation**:
  - Explicit informed consent on onboarding, zero public exposure of personal data, and one-click data erasure (`DELETE /api/me/data`).
- **Bilingual Fluent UI**:
  - Mobile-first React interface with complete English and Kannada support from day one.

---

## 🧠 AI Grievance Intelligence Layer

All AI invocations are isolated within [`backend/src/ai/`](backend/src/ai/) adhering to a clean `AiProvider` interface:

1. **Intake Classification & Severity Grading**:
   - **Endpoint**: `POST /api/complaints/analyze`
   - **Model**: `MODEL_FAST` (configurable in `.env`)
   - **Role**: Parses citizen complaint text and metadata to determine category (`garbage_dumping`, `pothole_road_damage`, `water_leakage_sewage`, `streetlight_fault`, `open_manhole`), confidence score, and urgency rating.
2. **Multilingual Formal Complaint Drafting**:
   - **Endpoint**: `POST /api/complaints/:id/prepare`
   - **Model**: `MODEL_DRAFT` (configurable in `.env`)
   - **Role**: Converts raw citizen input into professional, actionable grievance summaries with required municipal identifiers in English and Kannada.

---

## 🛠️ Setup & Running Locally

### Prerequisites
- Node.js 20+ or 22+
- Docker & Docker Compose (for PostgreSQL 16 + PostGIS)
- OpenAI-compatible AI API Key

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
# Groq retires models often; check https://console.groq.com/docs/deprecations before relying on a model ID. Model IDs are configured only via environment variables.
AI_BASE_URL="https://api.groq.com/openai/v1"
AI_API_KEY="your_api_key_here"
MODEL_FAST="openai/gpt-oss-20b"
MODEL_DRAFT="openai/gpt-oss-120b"
MODEL_VISION="qwen/qwen3.8-27b"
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
Open http://localhost:5173 in your browser.

---

## 🧪 Testing & Verification
- **AI Diagnostics**: `cd backend && npm run ai:check` (lists models, verifies classification & bilingual drafting)
- **Seed Validation Test**: `npm run validate:seed` (validates all authority sources and verification dates)
- **Before testing**: start the local database with `docker compose up -d`. Tests create and use their own databases (`civicflow_test`, `civicflow_e2e`), refuse any database that is not on this computer, and contact no outside service.
- **Backend tests**: `cd backend && npm test`
- **Frontend tests**: `cd frontend && npm test`
- **Browser journeys** (desktop and phone): `cd frontend && npm run test:e2e` (starts its own servers; uses installed Edge on Windows, Chrome elsewhere)
- **Lint, types, coverage**: `npm run lint`, `npm run typecheck`, `npm run test:coverage` in either folder
- **What is covered, and what is not**: [`docs/52_TESTING.md`](docs/52_TESTING.md)

---

## 🚀 Deployment (Vercel + Render + Hosted PostGIS + S3 Object Storage)

See [`docs/23_DEPLOYMENT.md`](docs/23_DEPLOYMENT.md) for full architectural guidelines and provider terms.

### 1. Hosted PostGIS Database (Neon / Supabase)
1. Provision a PostgreSQL 16 database.
2. Enable PostGIS: `CREATE EXTENSION IF NOT EXISTS postgis;`
3. Secure your `DATABASE_URL` (never commit or expose publicly).

### 2. Backend Web Service (Render)
- **Root Directory**: `backend`
- **Build Command**: `npm ci && npm run prisma:generate && npm run build`
- **Pre-Deploy / Migration Command**: `npm run migrate:prod`
- **Start Command**: `npm start`
- **Health Check Path**: `/health`
- **Required Environment Variables**:
  ```env
  NODE_ENV="production"
  DATABASE_URL="postgresql://user:password@host:5432/dbname?sslmode=require"
  JWT_SECRET="generate_a_random_64_character_secret_string"
  CORS_ORIGINS="https://civicflow.vercel.app,https://your-custom-domain.com"
  COOKIE_SAME_SITE="none"
  COOKIE_SECURE="true"
  STORAGE_PROVIDER="s3"
  S3_ENDPOINT="https://<account_id>.r2.cloudflarestorage.com"
  S3_BUCKET_NAME="civicflow-evidence-production"
  S3_REGION="auto"
  S3_ACCESS_KEY_ID="your_s3_key_id"
  S3_SECRET_ACCESS_KEY="your_s3_secret_key"
  AI_BASE_URL="https://api.groq.com/openai/v1"
  AI_API_KEY="your_production_ai_key"
  MODEL_FAST="openai/gpt-oss-20b"
  MODEL_DRAFT="openai/gpt-oss-120b"
  MODEL_VISION="qwen/qwen3.8-27b"
  ```

### 3. Production Authority Seeding
Run one-time seed against production database (enforces strict verification status):
```bash
cd backend
npm run validate:seed
npm run seed:prod
```
*(The production seed guard strictly refuses any record marked `SAMPLE` to prevent unverified authority data in production).*

### 4. Frontend Static App (Vercel)
- **Root Directory**: `frontend`
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable**:
  ```env
  VITE_API_BASE_URL="https://your-backend-app.onrender.com"
  ```

---

## 📄 License
This project is licensed under the [MIT License](LICENSE).
