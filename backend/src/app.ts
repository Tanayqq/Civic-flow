import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler } from './middleware/error.middleware';
import { generalRateLimiter } from './middleware/rate-limit.middleware';
import { authRouter } from './modules/auth/auth.routes';
import { getMe, deleteMyData } from './modules/auth/auth.controller';
import { authMiddleware } from './middleware/auth.middleware';
import { issueRouter } from './modules/issue/issue.routes';
import { authorityRouter } from './modules/authority/authority.routes';
import { evidenceRouter } from './modules/evidence/evidence.routes';
import { complaintRouter } from './modules/complaint/complaint.routes';

export const app = express();

// Security middleware: Helmet and CORS per requirement (6)
app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true, // Allow cookies across origins
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(generalRateLimiter);

// API Health Check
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
