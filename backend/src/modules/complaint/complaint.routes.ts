import { Router } from 'express';
import {
  createComplaint,
  listComplaints,
  getComplaint,
  prepareHandoff,
  markFiled,
  addReference,
  analyzeComplaint,
  draftComplaintController,
  getDuplicates,
} from './complaint.controller';
import { authMiddleware } from '../../middleware/auth.middleware';
import { aiRateLimiter } from '../../middleware/rate-limit.middleware';

export const complaintRouter = Router();

complaintRouter.use(authMiddleware as any);

complaintRouter.post('/analyze', aiRateLimiter, analyzeComplaint as any);
complaintRouter.post('/draft', aiRateLimiter, draftComplaintController as any);
complaintRouter.get('/duplicates', getDuplicates as any);
complaintRouter.post('/', createComplaint as any);
complaintRouter.get('/', listComplaints as any);
complaintRouter.get('/:id', getComplaint as any);
complaintRouter.post('/:id/prepare', prepareHandoff as any);
complaintRouter.post('/:id/mark-filed', markFiled as any);
complaintRouter.post('/:id/reference', addReference as any);
