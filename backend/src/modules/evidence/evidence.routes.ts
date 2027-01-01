import express, { Router, Request, Response, NextFunction } from 'express';
import {
  initEvidence,
  getEvidenceStatus,
  uploadEvidenceChunk,
  completeEvidenceUpload,
} from './evidence.controller';
import { authMiddleware } from '../../middleware/auth.middleware';
import { evidenceInitRateLimiter } from '../../middleware/rate-limit.middleware';

export const evidenceRouter = Router();

evidenceRouter.post('/init', authMiddleware as any, evidenceInitRateLimiter, initEvidence as any);
evidenceRouter.put(
  '/:id/upload',
  authMiddleware as any,
  express.raw({ type: '*/*', limit: '5mb' }),
  uploadEvidenceChunk as any
);
evidenceRouter.post('/:id/complete', authMiddleware as any, completeEvidenceUpload as any);

evidenceRouter.get('/:id/status', authMiddleware as any, getEvidenceStatus as any);
evidenceRouter.get('/:id/content', authMiddleware as any, getEvidenceStatus as any);

// Express body-parser uses `status`, while the app's error handler expects statusCode.
evidenceRouter.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: { code: 'INVALID_FILE_SIZE', message: 'Upload a photo up to 5MB' } });
  }
  return next(err);
});
