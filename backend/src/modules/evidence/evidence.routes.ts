import { Router } from 'express';
import { initEvidence, uploadEvidenceChunk } from './evidence.controller';
import { authMiddleware } from '../../middleware/auth.middleware';

export const evidenceRouter = Router();

evidenceRouter.post('/init', authMiddleware as any, initEvidence as any);
evidenceRouter.put('/:id/upload', authMiddleware as any, uploadEvidenceChunk as any);
