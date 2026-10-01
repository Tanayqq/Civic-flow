# Deployment Guide (Vercel + Render + hosted PostGIS + object storage)

Status: recommended setup. Items marked **VERIFY** depend on provider terms that change — check the provider's current pricing/docs page before relying on them. Use the exact variable and script names from `backend/.env.example` and each `package.json`; the names below are placeholders.

## Architecture
Browser → Vercel (frontend, static) → Render web service (Express API) → hosted Postgres with PostGIS (Neon or Supabase) + S3-compatible object storage (Cloudflare R2 / Supabase Storage / S3) + AI provider (Nebius, OpenAI-compatible).

## Why this split
- Vercel suits a static Vite build; Express is a long-running server and fits Render better than serverless.
- Render free Postgres expires (documented as 30 days, with a grace period; some sources say 90 — **VERIFY**). Do not keep real data there.
- Container disks are ephemeral: uploaded evidence must go to object storage, not local disk.

## Pre-deploy code changes (ask Antigravity)
1. Add an S3-compatible `StorageProvider` (private bucket, signed URLs, size/type limits). Keep `LocalStorageProvider` for local dev only.
2. Read all config from environment variables; validate them at startup (fail fast with clear errors).
3. Add `GET /health` (no auth, no DB heavy work) for uptime checks.
4. Configure CORS with exact allowed origins from an env var; no wildcard with credentials.
5. Cookies: if frontend and API are on different sites, use `SameSite=None; Secure` httpOnly cookies. Simpler: use one custom domain (app.* and api.*) or proxy `/api` through Vercel rewrites.
6. Trust the proxy (`app.set('trust proxy', 1)`) so rate limiting sees real client IPs.
7. Ensure `prisma migrate deploy` (not `migrate dev`) is used in deployment.
8. Separate seed modes: production seed must refuse `verification_status: SAMPLE` records (see validate-seed).

## Step-by-step

### 1. Database (Neon or Supabase)
- Create a project in a region near your users (India/Singapore if available — **VERIFY**).
- Enable the PostGIS extension (`CREATE EXTENSION IF NOT EXISTS postgis;`). **VERIFY** it is available on your plan.
- Copy the connection string (use the pooled and direct URLs as your ORM requires — **VERIFY** Prisma guidance for your provider).
- Never commit the connection string.

### 2. Object storage
- Create a private bucket; note endpoint, bucket name, access key, secret (**VERIFY** free limits and egress pricing).
- Set a CORS rule only if the browser uploads directly via signed URLs.
- Set a lifecycle/retention rule matching docs/13.

### 3. Backend on Render
- New → Web Service → connect the GitHub repo; root directory `backend`.
- Build command (confirm script names): `npm ci && npx prisma generate && npm run build`
- Pre-deploy/migration command: `npx prisma migrate deploy`
- Start command (confirm): `npm start`
- Add environment variables in the Render dashboard (never in the repo):
  - `NODE_ENV=production`
  - `DATABASE_URL`
  - `JWT_SECRET` (long random value; different from dev)
  - `CORS_ORIGINS` (your Vercel URL / custom domain)
  - `COOKIE_SETTINGS` as implemented (SameSite/Secure/domain)
  - Storage: bucket, endpoint, access key, secret
  - AI: `AI_BASE_URL`, `AI_API_KEY`, and the three model IDs (use the names in `.env.example`)
- Health check path: `/health`.
- Free plan spins down after ~15 minutes and takes ~1 minute to wake; for demos/judging use a paid Starter instance or an uptime monitor pinging `/health` every ~10 minutes (**VERIFY** current Render free-tier behaviour and monthly instance-hour limits).

### 4. Seed and validate
- Run `npm run validate:seed` locally and in CI first.
- Run the seed once against the hosted database (one-off job or locally with the production `DATABASE_URL`, then remove the URL from your shell history/env).
- Do not seed SAMPLE records into a production database.

### 5. Frontend on Vercel
- Import the repo; root directory `frontend`; framework preset Vite.
- Env var: `VITE_API_BASE_URL` (Render URL or api.* domain). Only put non-secret values in `VITE_*` variables — they are public.
- If using rewrites for `/api`, add them in `vercel.json` and keep CORS/cookies consistent.
- Add the Vercel domain to the backend's `CORS_ORIGINS`.

### 6. Domain and HTTPS
- Both platforms provide HTTPS by default. Camera and GPS require it.
- Optional: buy/use a domain; set `app.` → Vercel, `api.` → Render.

## Post-deploy checklist
- [ ] `/health` returns OK; API logs show no startup errors
- [ ] Register/login works from the deployed frontend (cookies accepted)
- [ ] Categories load in English and Kannada
- [ ] Camera + GPS work on a real Android phone and an iPhone over HTTPS
- [ ] Evidence upload lands in the private bucket (not local disk); signed URL works and expires
- [ ] AI analyze endpoint works; rate limiter active; provider spending limit/alerts set
- [ ] Handoff screen never shows SUBMITTED in assisted mode
- [ ] No `.env` or secrets in git (`git ls-files | grep -i env`; scan for keys)
- [ ] Database backups/export tested (**VERIFY** provider backup policy)
- [ ] CI green (PostGIS service container, validate-seed, tests)
- [ ] Privacy notice and consent text live; deletion path documented (docs/13)

## Secrets and access hygiene
- Keep secrets only in provider dashboards; rotate any key that was ever pasted into chat, logs or a commit.
- Use a fine-grained GitHub token limited to this repo (Contents + Workflows), short expiry, or SSH/credential manager.
- Enable 2FA on GitHub, Vercel, Render, database, storage and AI accounts.
- Set budget alerts/limits on the AI provider and storage.

## Costs to watch
AI calls per complaint, storage and egress for photos/video, database size, Render always-on instance. Track cost per complaint before opening to the public.

## Rollback
Keep the previous deployment available (Vercel and Render both keep deploy history — **VERIFY**). Take a database backup before any migration; migrations should be forward-only and tested on a copy first.

## When to move off this stack
Consider Railway or a small VPS if you want backend, DB and storage in one place; revisit hosting region and compliance needs before a wide launch (docs/13, docs/21).

## Antigravity prompt
"Read docs/23_DEPLOYMENT.md. Implement the pre-deploy code changes (S3-compatible StorageProvider, env validation, /health, CORS from env, cookie settings, trust proxy, migrate deploy script, production seed guard). Add deployment scripts and a README section with exact commands. Do not add real secrets. Run all tests and report."
