import express, { Router } from 'express';
import {
  initEvidence,
  uploadEvidenceChunk,
  completeEvidenceUpload,
} from './evidence.controller';
import { authMiddleware } from '../../middleware/auth.middleware';

export const evidenceRouter = Router();

evidenceRouter.post('/init', authMiddleware as any, initEvidence as any);
evidenceRouter.put(
  '/:id/upload',
  authMiddleware as any,
  express.raw({ type: '*/*', limit: '15mb' }),
  uploadEvidenceChunk as any
);
evidenceRouter.post('/:id/complete', authMiddleware as any, completeEvidenceUpload as any);
