# Deployment Guide (Vercel + Render + Neon PostGIS + S3 Object Storage)

Status: Production Reference Architecture. All pre-deploy code changes, production config guards, secret hygiene scanners, and seed mode guards are implemented and tested.

---

## 1. Architecture Overview
```
[Browser / Mobile]
       │
       ▼
 [Vercel (Frontend)] ─── HTTPS / Cross-Site Cookie ───► [Render Web Service (Express API)]
                                                               │
                       ┌───────────────────────────────────────┴───────────────────────────┐
                       ▼                                                                   ▼
       [Neon Serverless PostgreSQL 16]                                        [S3-Compatible Object Storage]
       • PostGIS Spatial Extension Enabled                                     • Cloudflare R2 / AWS S3
       • DATABASE_URL (Port 6543, Pooled)                                      • Private bucket (civicflow-evidence)
       • DIRECT_URL (Port 5432, Unpooled Migrations)                           • Time-limited signed URLs
```

---

## 2. Environment Variables Specification

Every variable is strictly declared in `backend/src/config/env.ts` and templated in `backend/.env.example`.

| Variable Name | Required in Prod? | Is Secret? | Description / Allowed Values |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | **YES** | Pooled PostgreSQL connection string (`?sslmode=require`). |
| `DIRECT_URL` | Optional | **YES** | Direct unpooled PostgreSQL connection string for migrations (`?sslmode=require`). |
| `PORT` | **Yes** | No | Server port. In production, Render injects `process.env.PORT` automatically. (Default: `4000` in dev). |
| `NODE_ENV` | **Yes** | No | Runtime mode: `production` \| `development` \| `test`. |
| `STAGING` | No | No | Must be set to `"true"` when running staging seeds (`seed:staging`). |
| `JWT_SECRET` | **Yes** | **YES** | Cryptographic session signing key (min 32 chars). Run `npm run gen:secret` to generate a random 48-byte key. Default dev values are rejected in production. |
| `FRONTEND_URL` | **Yes** | No | Frontend origin URL (e.g. `https://<your-vercel-url>`). |
| `CORS_ORIGINS` | **Yes** | No | Comma-separated allowed origins (e.g. `https://<your-vercel-url>`). In production, must use `https://`, no wildcards (`*`), no trailing slashes, cannot contain only localhost. |
| `COOKIE_SAME_SITE` | **Yes** | No | Cookie SameSite policy: `none` \| `lax` \| `strict`. In cross-domain deployments (Vercel + Render), use `none`. |
| `COOKIE_SECURE` | **Yes** | No | Boolean flag (`true` \| `false`). Required to be `true` when `COOKIE_SAME_SITE=none`. |
| `COOKIE_DOMAIN` | Optional | No | Optional cookie domain (e.g. `.civicflow.in` when using custom subdomains). |
| `STORAGE_PROVIDER` | **Yes** | No | `s3` (mandatory in production; `local` is rejected because Render disk is ephemeral). |
| `S3_ENDPOINT` | **Yes** (if S3) | No | S3 / Cloudflare R2 endpoint URL. |
| `S3_BUCKET_NAME` | **Yes** (if S3) | No | Bucket name (e.g. `civicflow-evidence-production`). |
| `S3_REGION` | **Yes** (if S3) | No | Region (e.g. `auto` for Cloudflare R2, `ap-south-1` for AWS). |
| `S3_ACCESS_KEY_ID` | **Yes** (if S3) | **YES** | Object storage access key ID. |
| `S3_SECRET_ACCESS_KEY` | **Yes** (if S3) | **YES** | Object storage secret key. |
| `S3_FORCE_PATH_STYLE`| Optional | No | `false` for AWS/R2, `true` for MinIO/custom. |
| `AI_BASE_URL` | Optional | No | AI API base URL (Default: `https://api.groq.com/openai/v1`). |
| `AI_API_KEY` | **Yes** (for AI) | **YES** | API key for AI classification and complaint drafting. |
| `MODEL_FAST` | Optional | No | Compact model for issue classification (Default: `openai/gpt-oss-20b`). |
| `MODEL_DRAFT` | Optional | No | Capable model for formal drafting (Default: `openai/gpt-oss-120b`). |
| `MODEL_VISION` | Optional | No | Vision model for photo analysis (Default: `qwen/qwen3.8-27b`). |
| `GEOCODING_PROVIDER` | Optional | No | `disabled` (default) \| `geoapify`. Optional reverse geocoding provider. |
| `GEOAPIFY_API_KEY` | Optional | **YES** | API key for Geoapify. Required ONLY when `GEOCODING_PROVIDER=geoapify`. Backend-only secret. |


---

## 3. Database: Neon Serverless Postgres with PostGIS

### Connection Strings & SSL Requirement
- Both connection strings **must include `?sslmode=require`** to prevent plaintext database communication.
- **Pooled Connection (`DATABASE_URL`)**:
  - Connects via connection pooling (e.g. Neon host with `-pooler` suffix such as `ep-xyz-pooler.region.neon.tech`).
  - Used by the Prisma client runtime for all incoming application queries to handle connection spikes.
- **Direct Connection (`DIRECT_URL`)**:
  - Connects directly to PostgreSQL (e.g. Neon host without `-pooler` such as `ep-xyz.region.neon.tech`).
  - Configured in `prisma/schema.prisma` datasource `directUrl = env("DIRECT_URL")`.
  - Required for running schema migrations (`prisma migrate deploy` / `prisma db push`) because connection poolers do not support transaction-level migration locks.

### PostGIS Extension Verification
PostGIS must be enabled before running migrations:
```sql
CREATE EXTENSION IF NOT EXISTS postgis;
```
The server checks `SELECT PostGIS_Version();` on startup and fails fast with a clear error if PostGIS is missing.

---

## 4. Seeding Rules: Production vs Staging

CivicFlow enforces strict data provenance guards (`AGENTS.md`):

| Script | Allowed Records | Guards & Restrictions |
| :--- | :--- | :--- |
| `npm run seed` | `VERIFIED` + `SAMPLE` | Development only. |
| `npm run seed:staging` | `VERIFIED` + `SAMPLE` | Allowed for staging testing, but **refuses to run** if `NODE_ENV=production` or if `STAGING=true` / `--staging` flag is omitted. |
| `npm run seed:prod` | `VERIFIED` only | Production deployment script. **Strictly refuses** to seed any record with `verification_status: SAMPLE` (e.g. unverified wards or boundary geometries). |

---

## 5. Cookie Architecture & Custom Domain Recommendation

### Cross-Site Setup (Default: `vercel.app` + `onrender.com`)
- Frontend and backend live on separate domains.
- Requires:
  ```env
  COOKIE_SAME_SITE="none"
  COOKIE_SECURE="true"
  ```
- Startup validator fails fast if `COOKIE_SAME_SITE=none` is set without `COOKIE_SECURE=true`.

### Preferred Setup for iOS / Safari: Custom Domain (`app.` and `api.`)
- Apple's Safari Intelligent Tracking Prevention (ITP) occasionally blocks third-party cross-site cookies between unrelated domains (`vercel.app` and `onrender.com`).
- **Recommendation**: Set up a custom domain (e.g. `civicflow.in`):
  - Frontend: `app.civicflow.in` (Vercel)
  - Backend: `api.civicflow.in` (Render)
  - Configure:
    ```env
    COOKIE_SAME_SITE="lax"
    COOKIE_SECURE="true"
    COOKIE_DOMAIN=".civicflow.in"
    ```
- This treats cookies as first-party across all browsers with 100% reliability.

---

## 6. Frontend Server Warm-up Handling

Render's free tier spins down instances after 15 minutes of inactivity. When a request arrives, the container boots in ~30–60 seconds.
- On frontend load, `api.checkHealth()` queries `GET /health` for up to 3 minutes: each request may wait 60 seconds, with 5, 10, then 15 second gaps, because Render answers bursts to a sleeping service with 429.
- On the live site, tries 1, 3, 5… go straight to the Render host and the others through the Vercel proxy. Render often refuses to wake a sleeping service for Vercel's shared addresses (`x-render-routing: hibernate-rate-limited`): on 2 January 2027 waking took 91 seconds through Vercel and 30 seconds directly. If the site or backend host changes, update `LIVE_SITE` and `LIVE_BACKEND` in `frontend/src/services/api.ts`, and keep the site in `CORS_ORIGINS`.
- While waiting, the frontend displays:
  - English: *"Waking up the server, this can take up to 3 minutes..."*
  - Kannada: *"ಸರ್ವರ್ ಅನ್ನು ಎಚ್ಚರಗೊಳಿಸಲಾಗುತ್ತಿದೆ, ಇದಕ್ಕೆ ಮೂರು ನಿಮಿಷಗಳವರೆಗೆ ತೆಗೆದುಕೊಳ್ಳಬಹುದು..."*
- Routes for **login** and **evidence capture** are actively blocked by `<ServerWarmupNotice isBlocking={true} />` until `/health` returns `{ status: "ok" }`, preventing citizen requests from dropping into a cold-start black hole.

---

## 7. Container Portability & Host-Switch Checklist

CivicFlow backend is 100% portable and does not rely on any Render-specific APIs or features. It includes a multi-stage `backend/Dockerfile` running as non-root user `node`.

### Switching from Render to Fly.io, Railway, AWS ECS, or a VPS:
1. **Container Image**:
   Build the existing Dockerfile:
   ```bash
   docker build -t civicflow-backend ./backend
   ```
2. **Environment Variables**:
   Export the exact same environment variables listed in Section 2 into the new platform's secret manager.
3. **Database & Storage**:
   Keep the same Neon connection string and S3/R2 bucket credentials.
4. **Update CORS & DNS**:
   Update `CORS_ORIGINS` in backend config and update the `/api` and `/health` rewrite destinations in `frontend/vercel.json` to the new host URL (the frontend calls the API on its own origin so the login cookie stays first-party).
5. **No Code Changes**:
   Zero application code changes required.


## Place search and photo upload recovery
The existing backend Geoapify key now supports explicit place search as well as reverse geocoding. Search text is sent only after Search/Enter; results are restricted to India and require citizen confirmation before assigning an issue pin. No search/geocoder result determines an authority. Separate bounded in-memory search/reverse caches share the provider rate limiter; they reset on restart and are not coordinated across instances.

Photos now upload through the authenticated CivicFlow backend PUT /api/evidence/:id/upload (5MB maximum), then finalize. Browser bucket PUT CORS and presigned expiry are no longer required for this client path. Render still requires valid private S3 write/read credentials and endpoint configuration. The live failure screenshot established a partial save, not its exact provider/network cause. Owner-only evidence status/content endpoints verify stored bytes/hash before serving a preview, with private/no-store responses. Real phone verification of production storage is still required.

Partial saves retain a user/photo-bound recovery pointer in sessionStorage. Retry reuses the original complaint idempotency key and evidence checkpoint. Lost initialization responses can still leave pending evidence records; no server init deduplication schema was introduced. Old reports without retained original photo/recovery context cannot be automatically repaired. No production data was modified during implementation.
