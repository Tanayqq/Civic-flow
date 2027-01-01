import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import { recordServerProblem } from '../infrastructure/server-problems';

// Requirement (6): Login rate limit to prevent brute-force attacks
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // Limit each IP to 10 login requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many login attempts. Please try again after 15 minutes.',
    },
  },
});

// Wrong passwords per account, whatever IP they come from: the per-IP limit above can be dodged with many
// addresses, or with a forged X-Forwarded-For by calling the backend host directly (see app.ts).
// shortcut: in-memory, so a restart clears it; move to a shared store when running more than one instance.
export const accountLoginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  keyGenerator: (req) => `login:${typeof req.body?.email === 'string' ? req.body.email.toLowerCase().slice(0, 254) : ''}`,
  requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  skipSuccessfulRequests: true,
  standardHeaders: false,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts. Please try again after 15 minutes.' },
  },
});

// Each new photo record allows a 5 MB upload, so cap how fast one account can fill photo storage.
export const evidenceInitRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req: any) => req.user?.userId || req.ip || 'anonymous',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many photos added. Please try again after one hour.' },
  },
});

export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // Limit each IP to 100 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
});

// Daily System-Wide AI Call Counter to protect upstream provider quota
let dailyAiCallCount = 0;
let currentAiDay = new Date().toISOString().slice(0, 10);

export function checkAndIncrementGlobalAiDailyCap(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== currentAiDay) {
    currentAiDay = today;
    dailyAiCallCount = 0;
  }
  if (dailyAiCallCount >= env.AI_DAILY_GLOBAL_CAP) {
    return false;
  }
  dailyAiCallCount++;
  return true;
}

export function resetGlobalAiDailyUsageForTesting() {
  dailyAiCallCount = 0;
}

export function setGlobalAiDailyUsageForTesting(count: number) {
  dailyAiCallCount = count;
}

// AI per-user hourly rate limiter: keyed by authenticated user ID (falls back to IP)
export const aiPerUserRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: () => env.AI_RATE_LIMIT_HOURLY,
  keyGenerator: (req: any) => {
    return req.user?.userId || req.ip || 'anonymous';
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_AI_REQUESTS',
      message: 'Hourly AI request limit exceeded. Please try again after one hour.',
    },
  },
});

// Chained AI Rate Limiter: checks per-user hourly limit and global daily quota
export const aiRateLimiter = (req: any, res: any, next: any) => {
  aiPerUserRateLimiter(req, res, (err: any) => {
    if (err) return next(err);
    if (!checkAndIncrementGlobalAiDailyCap()) {
      void recordServerProblem('AI', 'DAILY_CAP_REACHED');
      return res.status(429).json({
        success: false,
        error: {
          code: 'AI_DAILY_QUOTA_EXCEEDED',
          message: 'Daily system-wide AI processing quota has been reached. Please try again tomorrow.',
        },
      });
    }
    next();
  });
};

/**
 * Rate Limiter for Reverse Geocoding
 * Protects upstream free tier limits (Geoapify free tier: 5 req/s, 3,000 req/day).
 * Limits each authenticated citizen / client IP to 20 requests per minute.
 * CAUTION: In-memory store resets on restart and does not coordinate multiple instances.
 */
export const geocodingRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20, // Max 20 reverse geocodes per minute per client
  keyGenerator: (req: any) => {
    return req.user?.userId || req.ip || 'anonymous';
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many address lookup requests. Please try again after a minute.',
    },
  },
});

// Guest sessions create a DB row each, so cap them per IP separately from login attempts.
export const guestRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'TOO_MANY_REQUESTS', message: 'Too many guest sessions from this network. Please try again later.' } },
});
