import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { generalRateLimiter } from './middleware/rate-limit.middleware';
import { csrfProtection, getCsrfTokenHandler } from './middleware/csrf.middleware';
import { authRouter } from './modules/auth/auth.routes';
import { getMe, deleteMyData } from './modules/auth/auth.controller';
import { authMiddleware } from './middleware/auth.middleware';
import { issueRouter } from './modules/issue/issue.routes';
import { authorityRouter } from './modules/authority/authority.routes';
import { evidenceRouter } from './modules/evidence/evidence.routes';
import { complaintRouter } from './modules/complaint/complaint.routes';

export const app = express();

// Trust reverse proxy (Render, Cloudflare, ALB) so rate limiting sees real client IPs (Item 6)
app.set('trust proxy', 1);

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
      return callback(new Error(`Origin '${origin}' not allowed by CORS`));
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

// Lightweight uptime health check without auth or heavy DB work: reduced to {status: "ok"}
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(generalRateLimiter);

// Anti-CSRF protection for state-changing requests using cookie authentication
app.use(csrfProtection);

// CSRF token retrieval endpoint
app.get('/api/csrf-token', getCsrfTokenHandler);

// Secondary API Health Check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'CivicFlow Bengaluru Backend',
    version: '1.0.0',
    phase: 'Phase 1 - Foundation & Skeleton',
    timestamp: new Date().toISOString(),
  });
});

// User self & data erasure routes (Doc 12 & DPDP Act 2023)
app.get('/api/me', authMiddleware as any, getMe as any);
app.delete('/api/me/data', authMiddleware as any, deleteMyData as any);

// Modular Routes
app.use('/api/auth', authRouter);
app.use('/api', issueRouter);
app.use('/api/authorities', authorityRouter);
app.use('/api/evidence', evidenceRouter);
app.use('/api/complaints', complaintRouter);

// Global Error Handler
app.use(errorHandler);
