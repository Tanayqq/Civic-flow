import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF Protection Middleware
 *
 * Defends against Cross-Site Request Forgery (CSRF) for state-changing requests
 * that rely on ambient cookie authentication (`req.cookies.token`).
 *
 * OWASP Defense:
 * Custom Request Header Verification (`X-Requested-With` or `X-CSRF-Token` or `X-CSRF-Protection`).
 * Browsers forbid cross-origin HTML forms and simple requests from setting custom headers
 * without an explicit CORS preflight check.
 *
 * Requests authenticated via `Authorization: Bearer <token>` (mobile clients, CLI, API keys)
 * or safe HTTP methods (`GET`, `HEAD`, `OPTIONS`) bypass this check.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  // 1. Safe methods bypass CSRF checks
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  // 2. Public auth endpoints do not have user cookies yet
  const publicAuthPaths = ['/api/auth/login', '/api/auth/register'];
  if (publicAuthPaths.includes(req.path)) {
    return next();
  }

  // 3. Check if request is using cookie authentication
  const hasAuthCookie = Boolean(req.cookies && req.cookies.token);

  // If request is NOT using cookie authentication (e.g. Bearer token in Authorization header), CSRF does not apply
  if (!hasAuthCookie) {
    return next();
  }

  // 4. Verify presence of custom anti-CSRF header
  const csrfHeader =
    req.headers['x-csrf-token'] ||
    req.headers['x-requested-with'] ||
    req.headers['x-csrf-protection'];

  if (!csrfHeader || (typeof csrfHeader === 'string' && csrfHeader.trim() === '')) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_PROTECTION_REQUIRED',
        message:
          'State-changing request with cookie authentication requires a CSRF protection header (e.g. X-Requested-With: XMLHttpRequest or X-CSRF-Token).',
      },
    });
  }

  return next();
}

/**
 * Generates an anti-CSRF token endpoint for clients utilizing double-submit cookie patterns.
 */
export function getCsrfTokenHandler(_req: Request, res: Response) {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie('csrf_token', token, {
    httpOnly: false, // Accessible by JavaScript client to send in X-CSRF-Token header
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
  return res.json({
    success: true,
    data: { csrfToken: token },
  });
}
