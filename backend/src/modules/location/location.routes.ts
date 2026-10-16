import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { geocodingRateLimiter } from '../../middleware/rate-limit.middleware';
import { reverseGeocodeController } from './location.controller';

export const locationRouter = Router();

// GET /api/location/reverse-geocode?lat=...&lng=...&lang=...
locationRouter.get(
  '/reverse-geocode',
  authMiddleware as any,
  geocodingRateLimiter as any,
  reverseGeocodeController as any
);
