import {privacyRouter} from './modules/privacy/privacy.routes';
import {communityRouter} from './modules/complaint/community-share';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { watchServerErrors } from './infrastructure/server-problems';
import { generalRateLimiter } from './middleware/rate-limit.middleware';
import { csrfProtection } from './middleware/csrf.middleware';
import { authRouter } from './modules/auth/auth.routes';
import { getMe, deleteMyData,exportMyData } from './modules/auth/auth.controller';
import { authMiddleware } from './middleware/auth.middleware';
import { issueRouter } from './modules/issue/issue.routes';
import { authorityRouter } from './modules/authority/authority.routes';
import { evidenceRouter } from './modules/evidence/evidence.routes';
import { complaintRouter } from './modules/complaint/complaint.routes';
import { locationRouter } from './modules/location/location.routes';

export const app = express();

// Two proxy hops: Vercel (frontend proxies /api, and sets X-Forwarded-For to the client IP) then Render.
// This lets rate limiting see each citizen's IP instead of Vercel's.
// shortcut: a caller hitting Render directly can spoof X-Forwarded-For to dodge per-IP limits; restrict direct access if abused.
app.set('trust proxy', 2);

// Security middleware: Helmet and strict CORS from env var (Item 4)
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server, unit tests)
      if (!origin) return callback(null, true);
      if (env.CORS_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      const corsErr = new Error(`Origin '${origin}' not allowed by CORS`);
      (corsErr as any).statusCode = 403;
      (corsErr as any).code = 'FORBIDDEN_ORIGIN';
      return callback(corsErr);
    },
    credentials: true, // Allow cookies across explicit allowed origins (no wildcard)
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Requested-With',
      'X-CSRF-Token',
      'X-CSRF-Protection',
    ],
  })
);

// Lightweight uptime health checks without auth or DB work: reduced to {status: "ok"}.
// Mounted above the rate limiter: uptime monitors share IPs with other traffic and got 429s.
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Secondary API Health Check: reduced to {status: "ok"} (Item 5)
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// Item 1: General rate limiter mounted above cookieParser and body parsers so floods are rejected before parsing
app.use(watchServerErrors);
app.use(generalRateLimiter);

app.use(cookieParser());

// Item 2: Larger limit (7mb) specifically for AI intake photo uploads before global parser
app.post('/api/complaints/analyze', express.json({ limit: '7mb' }));

// Item 2: Global body parsers capped at 100kb
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// PostgreSQL cannot store NUL characters: refuse them here instead of failing later with a server error (and an alert email).
const hasNul = (value: unknown): boolean => typeof value === 'string' ? value.includes('\0')
  : value !== null && typeof value === 'object' && Object.entries(value).some(([key, item]) => key.includes('\0') || hasNul(item));
app.use((req, res, next) => {
  if (!/%00/.test(req.originalUrl) && !hasNul(req.body)) return next();
  return res.status(400).json({ success: false, error: { code: 'INVALID_CHARACTERS', message: 'Request contains characters that are not allowed' } });
});

// Anti-CSRF protection for state-changing requests using cookie authentication
app.use(csrfProtection);

// User self & data erasure routes (Doc 12 & DPDP Act 2023)
app.get('/api/me', authMiddleware as any, getMe as any);
app.get('/api/me/export',authMiddleware as any,exportMyData as any);
app.delete('/api/me/data', authMiddleware as any, deleteMyData as any);

// Modular Routes
app.use('/api',privacyRouter);
app.use('/api/auth', authRouter);
app.use('/api', issueRouter);
app.use('/api/authorities', authorityRouter);
app.use('/api/evidence', evidenceRouter);
app.use('/api',communityRouter);
app.use('/api/complaints', complaintRouter);
app.use('/api/location', locationRouter);

// Global Error Handler
app.use(errorHandler);
