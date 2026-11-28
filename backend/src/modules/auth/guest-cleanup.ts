import { prisma } from '../../infrastructure/db';
import { deleteUserAndData } from './auth.controller';

// A guest session lasts 7 days, after which nobody can open that guest's reports again.
// 30 days leaves a wide margin; guests who saved their reports by registering are no longer guests.
export const GUEST_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function purgeExpiredGuests(now = new Date()): Promise<{ deleted: number; failed: number }> {
  const cutoff = new Date(now.getTime() - GUEST_RETENTION_DAYS * DAY_MS);
  const expired = await prisma.user.findMany({ where: { role: 'guest', created_at: { lt: cutoff } }, select: { id: true } });
  let deleted = 0, failed = 0;
  for (const { id } of expired) {
    // One failure (e.g. photo storage briefly unavailable) must not stop the rest; the next run retries it.
    try { await deleteUserAndData(id); deleted++; } catch { failed++; }
  }
  if (deleted || failed) console.log(`[GUEST_CLEANUP] deleted=${deleted} failed=${failed}`);
  return { deleted, failed };
}

// Runs on start-up and then daily while the server is awake (Render's free plan has no cron jobs).
export function scheduleGuestCleanup(): NodeJS.Timeout {
  const run = () => { purgeExpiredGuests().catch(() => console.error('[GUEST_CLEANUP] run failed')); };
  run();
  return setInterval(run, DAY_MS).unref();
}
