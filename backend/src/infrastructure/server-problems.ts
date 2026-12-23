import { Request, Response, NextFunction } from 'express';
import { prisma } from './db';

const BUCKET_MS = 15 * 60 * 1000;

/**
 * Counts a server problem for the scheduled check in .github/workflows/uptime.yml, which emails about it.
 * `where` and `code` must be fixed labels: never citizen text, IDs, or raw error messages.
 * One row per kind of problem per 15 minutes. Never throws: a failed record must not affect the citizen's request.
 */
// shortcut: rows are never deleted (at most 96 a day per kind of problem); prune them if the table grows.
export async function recordServerProblem(where: string, code: string): Promise<void> {
  try {
    const id = `server_problem:${Math.floor(Date.now() / BUCKET_MS)}:${where}:${code}`;
    // created_at moves to the latest occurrence, so repeats after a check are reported by the next one.
    await prisma.$executeRaw`
      INSERT INTO "AuditLog" (id, action, entity, metadata, created_at)
      VALUES (${id}, 'server_problem', ${where}, jsonb_build_object('code', ${code}::text, 'count', 1), now() AT TIME ZONE 'UTC')
      ON CONFLICT (id) DO UPDATE SET
        metadata = jsonb_set("AuditLog".metadata, '{count}', to_jsonb(("AuditLog".metadata->>'count')::int + 1)),
        created_at = EXCLUDED.created_at`;
  } catch {
    console.error('[SERVER_PROBLEM_NOT_RECORDED]');
  }
}

/** Keeps only plain route words; IDs, share tokens and anything else become ":id". The query string is dropped. */
export function safeRoute(method: string, url: string): string {
  const path = url.split('?')[0].split('/').map(s => (s === '' || /^[a-z-]{1,20}$/.test(s) ? s : ':id')).join('/');
  return `${method} ${path}`;
}

/** Watches final status codes, so 5xx answers sent directly by a controller are counted as well as thrown errors. */
export function watchServerErrors(req: Request, res: Response, next: NextFunction) {
  res.on('finish', () => {
    if (res.statusCode >= 500) {
      void recordServerProblem(safeRoute(req.method, req.originalUrl), res.locals.diagnosticCode ?? `HTTP_${res.statusCode}`);
    }
  });
  next();
}
