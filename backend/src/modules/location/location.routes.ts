import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { geocodingRateLimiter } from '../../middleware/rate-limit.middleware';
import { nearbyLandmarksController, reverseGeocodeController, searchPlacesController } from './location.controller';

export const locationRouter = Router();

// GET /api/location/reverse-geocode?lat=...&lng=...&lang=...
locationRouter.get(
  '/reverse-geocode',
  authMiddleware as any,
  geocodingRateLimiter as any,
  reverseGeocodeController as any
);

locationRouter.get('/search', authMiddleware as any, geocodingRateLimiter as any, searchPlacesController as any);
locationRouter.get('/nearby-landmarks', authMiddleware as any, geocodingRateLimiter as any, nearbyLandmarksController as any);
