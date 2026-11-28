import { describe, it, expect, afterAll } from 'vitest';
import { prisma } from '../infrastructure/db';
import { purgeExpiredGuests, GUEST_RETENTION_DAYS } from '../modules/auth/guest-cleanup';

const DAY = 24 * 60 * 60 * 1000;
const tag = `cleanup-${Date.now()}`;
const ids: string[] = [];
const user = async (role: string, ageDays: number) => {
  const u = await prisma.user.create({ data: { email: `${tag}-${ids.length}@example.test`, password_hash: 'x', name: 'Cleanup test', role, created_at: new Date(Date.now() - ageDays * DAY) } });
  ids.push(u.id);
  return u;
};

afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: ids } } }); });

describe('expired guest cleanup', () => {
  it('deletes only guests older than the retention period, with their reports', async () => {
    const oldGuest = await user('guest', GUEST_RETENTION_DAYS + 1);
    const newGuest = await user('guest', GUEST_RETENTION_DAYS - 1);
    const oldCitizen = await user('citizen', GUEST_RETENTION_DAYS + 100);
    const category = await prisma.issueCategory.findFirstOrThrow();
    await prisma.complaint.create({ data: { civicflow_id: `${tag}-cf`, user_id: oldGuest.id, category_id: category.category_id, description: 'Old guest report', location_lat: 12.97, location_lng: 77.59 } });

    const result = await purgeExpiredGuests();

    expect(result.failed).toBe(0);
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(await prisma.user.findUnique({ where: { id: oldGuest.id } })).toBeNull();
    expect(await prisma.complaint.count({ where: { civicflow_id: `${tag}-cf` } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: newGuest.id } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: oldCitizen.id } })).not.toBeNull();
  });
});
