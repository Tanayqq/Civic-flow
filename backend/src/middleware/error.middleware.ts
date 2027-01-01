import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

/**
 * Allowlist of safe diagnostic error codes permitted in production server logs.
 * Any unknown, missing, or arbitrary error code is mapped to 'INTERNAL_SERVER_ERROR'
 * to avoid leaking arbitrary text or sensitive tokens via error code properties.
 */
export const ALLOWLISTED_DIAGNOSTIC_CODES = new Set([
  'INTERNAL_SERVER_ERROR',
  'DATABASE_ERROR',
  'DATABASE_CONNECTION_ERROR',
  'AI_SERVICE_ERROR',
  'SPATIAL_QUERY_ERROR',
  'STORAGE_PROVIDER_ERROR',
  'SEED_VALIDATION_ERROR',
  'CONFIGURATION_ERROR',
  'NOTIFICATION_ERROR',
  'AUTHORITY_RESOLUTION_ERROR',
  'GEOCODING_SERVICE_ERROR',
  'GEOCODING_DISABLED',
  'GEOCODING_TIMEOUT',
]);

/**
 * Resolves an allowlisted diagnostic code for production logging.
 * Unknown codes become INTERNAL_SERVER_ERROR.
 */
export function resolveDiagnosticCode(code?: unknown): string {
  if (typeof code === 'string' && ALLOWLISTED_DIAGNOSTIC_CODES.has(code)) {
    return code;
  }
  return 'INTERNAL_SERVER_ERROR';
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  // Return clean 403 for disallowed CORS origins without console logging
  if (err.statusCode === 403 || (err.message && err.message.includes('not allowed by CORS'))) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN_ORIGIN',
        message: 'Origin not allowed by CORS',
      },
    });
  }

  // Handle client-side payload validation errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: err.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
    });
  }

  // Prisma: a unique value was just taken, or the row changed between read and write. Two requests raced; not a server fault.
  if (err?.code === 'P2002' || err?.code === 'P2025') {
    return res.status(409).json({
      success: false,
      error: { code: 'CONFLICT', message: 'This was changed by another request. Please try again.' },
    });
  }

  const statusCode = typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
    ? err.statusCode
    : 500;

  // Handle 5xx Unexpected Server Errors:
  // Production error logging logs ONLY a fixed event label and an allowlisted diagnostic code.
  // Arbitrary error messages, stack traces, nested objects, request payloads, and custom error properties
  // are never logged, eliminating any reliance on regex redaction.
  if (statusCode >= 500) {
    const diagnosticCode = resolveDiagnosticCode(err?.code);
    console.error('[UNEXPECTED_SERVER_ERROR]', diagnosticCode);
    if (res.locals) res.locals.diagnosticCode = diagnosticCode;

    // Always return a fixed generic public message
    return res.status(statusCode).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred. Please try again later.',
      },
    });
  }

  // Controlled 4xx client errors
  return res.status(statusCode).json({
    success: false,
    error: {
      code: typeof err.code === 'string' ? err.code : 'BAD_REQUEST',
      message: typeof err.message === 'string' && err.message ? err.message : 'Invalid request',
    },
  });
}
