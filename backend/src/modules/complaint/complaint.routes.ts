import {saveLandmark} from './landmark';
import {saveFollowUp,getFollowUpPack} from './follow-up';
import { getAssistedHandoff, recordHandoffOpened, reportHandoffLinkProblem } from './assisted-handoff';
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

complaintRouter.use((req, res, next) => {
  if (req.method === 'GET' && req.path.endsWith('/handoff')) res.set('Cache-Control', 'private, no-store');
  next();
});
complaintRouter.use(authMiddleware as any);

complaintRouter.post('/analyze', aiRateLimiter, analyzeComplaint as any);
complaintRouter.post('/draft', aiRateLimiter, draftComplaintController as any);
complaintRouter.get('/duplicates', getDuplicates as any);
complaintRouter.get('/nearby',getDuplicates as any);
complaintRouter.post('/', createComplaint as any);
complaintRouter.get('/', listComplaints as any);
complaintRouter.get('/:id', getComplaint as any);
complaintRouter.get('/:id/handoff', getAssistedHandoff as any);
complaintRouter.post('/:id/handoff-opened', recordHandoffOpened as any);
complaintRouter.post('/:id/handoff-link-problem', reportHandoffLinkProblem as any);
complaintRouter.post('/:id/prepare', prepareHandoff as any);
complaintRouter.post('/:id/mark-filed', markFiled as any);
complaintRouter.post('/:id/reference', addReference as any);

complaintRouter.post('/:id/follow-ups',saveFollowUp as any);

complaintRouter.get('/:id/follow-up-pack',getFollowUpPack as any);

complaintRouter.post('/:id/landmark',saveLandmark as any);
