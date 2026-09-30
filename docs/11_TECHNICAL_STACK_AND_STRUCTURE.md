# Technical Stack and Structure (single source for folder layout)

## Stack
Frontend: React + TypeScript (i18n library, map library, PWA-ready)
Backend: Node.js + Express + TypeScript
Database: PostgreSQL + PostGIS
Storage: S3-compatible object storage
Optional: Redis (rate limits, queues)
Testing: Vitest/Jest, Playwright for E2E
Auth: choose in Phase 1 — email/Google login first; phone OTP later (SMS cost)

## Structure
CivicFlow/
├── AGENTS.md
├── frontend/ src/{app,components,features,services,models,hooks,theme,i18n,utils} tests/
├── backend/ src/{modules,infrastructure,middleware,tests}
│   modules: auth, evidence, location, issue, ai, authority, complaint, notifications
│   adapters: ManualHandoff, Mock, (Email, OfficialApi later)
├── authority-data/ {states,districts,apex,city-corporations,wards,authorities,departments,service-areas,submission-channels} + seed script
├── docs/ (this plan, Phase 0 findings)
└── README.md

Provider interfaces: location, AI, storage, notifications, authority adapters.
Authority data stays separate from application logic.
