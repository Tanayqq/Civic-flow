import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { getLocationProvider } from '../../infrastructure/providers/location.provider';

const coordinateParam = (name: string, min: number, max: number) =>
  z.preprocess((val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : null;
    }
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  }, z.number({ invalid_type_error: `${name} must be a valid finite number between ${min} and ${max}` })
    .min(min, { message: `${name} must be between ${min} and ${max}` })
    .max(max, { message: `${name} must be between ${min} and ${max}` }));

const reverseGeocodeQuerySchema = z.object({
  lat: coordinateParam('lat', -90, 90),
  lng: coordinateParam('lng', -180, 180),
  lang: z.enum(['en', 'kn']).optional().default('en'),
});

export async function reverseGeocodeController(req: Request, res: Response, next: NextFunction) {
  try {
    const parseResult = reverseGeocodeQuerySchema.safeParse(req.query);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_QUERY',
          message: parseResult.error.errors.map((e) => e.message).join('; '),
        },
      });
    }

    const { lat, lng, lang } = parseResult.data;
    const provider = getLocationProvider();
    const result = await provider.reverseGeocode(lat, lng, lang);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    if (err?.code === 'GEOCODING_DISABLED') {
      return res.status(503).json({
        success: false,
        error: {
          code: 'GEOCODING_DISABLED',
          message: 'Geocoding service is currently disabled',
        },
      });
    }
    if (err?.code === 'RATE_LIMIT_EXCEEDED') {
      return res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: err.message || 'Rate limit exceeded for geocoding',
        },
      });
    }
    if (err?.code === 'GEOCODING_TIMEOUT') {
      return res.status(504).json({
        success: false,
        error: {
          code: 'GEOCODING_TIMEOUT',
          message: 'Geocoding request timed out',
        },
      });
    }
    if (err?.code === 'GEOCODING_SERVICE_ERROR') {
      return res.status(502).json({
        success: false,
        error: {
          code: 'GEOCODING_SERVICE_ERROR',
          message: 'Geocoding service unavailable or failed',
        },
      });
    }
    return next(err);
  }
}
