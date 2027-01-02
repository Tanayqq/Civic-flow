import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { app } from '../app';
import { env } from '../config/env';
import { prisma } from '../infrastructure/db';

// Made-up accounts in the test database only.
const users: string[] = [];
let lastIp = 0;
const call = (method: 'get' | 'post' | 'delete', url: string, cookie = '') =>
  request(app)[method](url).set('X-Forwarded-For', `10.88.${Math.floor(++lastIp / 250)}.${lastIp % 250}, 1.1.1.1`)
    .set('X-Requested-With', 'XMLHttpRequest').set('Cookie', cookie);
const guest = async () => {
  const res = await call('post', '/api/auth/guest').send({ consentGiven: true });
  users.push(res.body.data.user.id);
  return { id: res.body.data.user.id as string, cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0] };
};
const report = { categoryId: 'cat-pothole', description: 'Lifecycle test pothole', locationLat: 13.34, locationLng: 77.1 };
const save = (cookie: string, extra: object = {}, key = randomUUID()) =>
  call('post', '/api/complaints', cookie).set('Idempotency-Key', key).send({ ...report, ...extra });
const result = (res: request.Response) => [res.status, res.body.error?.code];

let owner: Awaited<ReturnType<typeof guest>>, other: typeof owner;
beforeAll(async () => { owner = await guest(); other = await guest(); });
afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); });

describe('sessions', () => {
  const payload = () => ({ userId: owner.id, role: 'guest' });
  it.each([
    ['expired', () => jwt.sign(payload(), env.JWT_SECRET, { expiresIn: -1 })],
    ['signed with another key', () => jwt.sign(payload(), 'x'.repeat(40))],
    ['unsigned', () => jwt.sign(payload(), '', { algorithm: 'none' })],
    ['altered', () => { const [h, , s] = jwt.sign(payload(), env.JWT_SECRET).split('.'); return [h, Buffer.from(JSON.stringify({ ...payload(), role: 'admin' })).toString('base64url'), s].join('.'); }],
    ['nonsense', () => 'not-a-token'],
  ])('refuses an %s session', async (_name, token) => {
    expect(result(await call('get', '/api/me', `token=${token()}`))).toEqual([401, 'INVALID_TOKEN']);
  });

  it('signs out by clearing the same cookie that signing in set', async () => {
    const cookie = ((await call('post', '/api/auth/logout', owner.cookie)).headers['set-cookie'] as unknown as string[])[0];
    expect(cookie).toMatch(/^token=;/);
    expect(new Date(/Expires=([^;]+)/.exec(cookie)![1]).getTime()).toBeLessThan(Date.now());
    expect(cookie).toMatch(/Path=\/(;|$)/);
    expect(cookie).toContain('HttpOnly');
  });
});

describe('saving a report', () => {
  it.each([
    ['a 5-letter description', { description: 'abcde' }, { description: 'abcde' }], ['the north pole', { locationLat: 90 }, { location_lat: 90 }],
    ['the date line', { locationLng: -180 }, { location_lng: -180 }], ['Kannada text', { description: 'ರಸ್ತೆ ಗುಂಡಿ' }, { description: 'ರಸ್ತೆ ಗುಂಡಿ' }],
  ] as [string, object, object][])('accepts %s', async (_name, extra, saved) => {
    const res = await save(owner.cookie, extra);
    expect(res.status).toBe(201);
    expect(res.body.data.complaint).toMatchObject({ category_id: 'cat-pothole', status: 'DRAFT', description: report.description, location_lat: 13.34, location_lng: 77.1, ...saved });
  });

  it.each([
    ['a 4-letter description', { description: 'abcd' }, 'VALIDATION_ERROR'], ['no description', { description: null }, 'VALIDATION_ERROR'],
    ['a latitude beyond the pole', { locationLat: 90.0001 }, 'VALIDATION_ERROR'], ['a longitude beyond the date line', { locationLng: 180.0001 }, 'VALIDATION_ERROR'],
    ['a location sent as text', { locationLat: '13.34' }, 'VALIDATION_ERROR'], ['a missing location', { locationLat: null }, 'VALIDATION_ERROR'],
    ['an unknown category', { categoryId: 'cat-none' }, 'INVALID_CATEGORY'], ['an unknown station', { stationCode: 'ZZZZ', stationName: 'X', stationConfirmed: true }, 'INVALID_STATION_SELECTION'],
  ])('refuses %s and saves nothing', async (_name, extra, code) => {
    const before = await prisma.complaint.count({ where: { user_id: other.id } });
    expect(result(await save(other.cookie, extra))).toEqual([400, code]);
    expect(await prisma.complaint.count({ where: { user_id: other.id } })).toBe(before);
  });

  it('answers broken JSON as a bad request, not a server error', async () => {
    const res = await call('post', '/api/complaints', owner.cookie).set('Content-Type', 'application/json').send('{"description": ');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules/);
  });

  it('ignores an owner, status or authority the sender tries to set', async () => {
    const res = await save(owner.cookie, { user_id: other.id, userId: other.id, status: 'RESOLVED', routingConfidence: 'HIGH', wardId: 'w', official_reference: 'FAKE' });
    const row = await prisma.complaint.findUniqueOrThrow({ where: { id: res.body.data.complaint.id } });
    expect(row).toMatchObject({ user_id: owner.id, status: 'DRAFT', routing_confidence: 'MANUAL_CHECK', ward_id: null, official_reference: null });
  });

  it('treats a save key as belonging to one report of one person', async () => {
    const key = randomUUID(), first = await save(owner.cookie, {}, key), id = first.body.data.complaint.id;
    const again = await save(owner.cookie, {}, key);
    expect([again.status, again.body.data.complaint.id, again.body.data.idempotent_replay]).toEqual([200, id, true]);
    expect(result(await save(owner.cookie, { description: 'Something else' }, key))).toEqual([409, 'IDEMPOTENCY_CONFLICT']);
    const theirs = await save(other.cookie, {}, key);
    expect(theirs.status).toBe(201);
    expect(theirs.body.data.complaint.id).not.toBe(id);
  });
});

describe('recording that the citizen filed it', () => {
  const filed = async () => {
    const id = (await save(owner.cookie)).body.data.complaint.id as string;
    await prisma.complaint.update({ where: { id }, data: { status: 'READY_TO_FILE' } });
    return id;
  };
  const history = (id: string, status: string) => prisma.statusHistory.findMany({ where: { complaint_id: id, status } });
  const reference = (id: string, value: unknown) => call('post', `/api/complaints/${id}/reference`, owner.cookie).send({ reference: value });

  it('records one filing, as the citizen’s own word, when the button is pressed twice at once', async () => {
    const id = await filed();
    const press = () => call('post', `/api/complaints/${id}/mark-filed`, owner.cookie);
    const statuses = (await Promise.all([press(), press()])).map(res => res.status);
    expect(statuses).toContain(200);
    for (const status of statuses) expect([200, 409]).toContain(status);
    expect(await history(id, 'FILED_BY_CITIZEN')).toHaveLength(1);
    expect((await press()).status).toBe(200);
    const rows = await history(id, 'FILED_BY_CITIZEN');
    expect(rows.map(r => [r.source, r.is_verified])).toEqual([['citizen_reported', false]]);
  });

  it('keeps a trimmed reference once, and never marks it as official', async () => {
    const id = await filed();
    expect(result(await reference(id, 'GBA-1'))).toEqual([409, 'INVALID_COMPLAINT_STATE']);
    await call('post', `/api/complaints/${id}/mark-filed`, owner.cookie);
    for (const bad of [undefined, '', '   ', 12345, 'x'.repeat(201)]) expect(result(await reference(id, bad))).toEqual([400, 'INVALID_REFERENCE']);
    expect((await reference(id, `  ${'x'.repeat(200)}  `)).body.data.complaint.official_reference).toBe('x'.repeat(200));
    expect((await reference(id, 'GBA-1')).status).toBe(200);
    expect((await reference(id, ' GBA-1 ')).status).toBe(200); // the same one again adds nothing
    const rows = await history(id, 'OFFICIAL_REFERENCE_RECORDED');
    expect(rows.map(r => [r.source, r.is_verified])).toEqual([['citizen_reported', false], ['citizen_reported', false]]);
  });
});

describe('a person’s own data', () => {
  it('lists and exports only their reports, without the password record or storage paths', async () => {
    const mine = await guest(), id = (await save(mine.cookie)).body.data.complaint.id;
    await prisma.evidence.create({ data: { complaint_id: id, file_path: 'evidence/private-path.jpg', file_size: 1, mime_type: 'image/jpeg', server_sha256: '' } });
    await save(other.cookie, { description: 'Belongs to somebody else' });
    expect((await call('get', '/api/complaints', mine.cookie)).body.data.complaints.map((c: any) => c.id)).toEqual([id]);
    const res = await call('get', '/api/me/export', mine.cookie);
    expect(res.body.data.complaints.map((c: any) => c.id)).toEqual([id]);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(JSON.stringify(res.body)).not.toMatch(/password|private-path|somebody else/i);
  });

  it('deletes everything of theirs, nothing of others, and the old session stops working', async () => {
    const leaving = await guest(), id = (await save(leaving.cookie)).body.data.complaint.id;
    const kept = await prisma.complaint.count({ where: { user_id: other.id } });
    expect((await call('delete', '/api/me/data', leaving.cookie)).status).toBe(200);
    expect(await prisma.complaint.count({ where: { id } })).toBe(0);
    expect(await prisma.statusHistory.count({ where: { complaint_id: id } })).toBe(0);
    expect(await prisma.complaint.count({ where: { user_id: other.id } })).toBe(kept);
    expect((await call('get', '/api/me', leaving.cookie)).status).toBe(404);
    expect((await save(leaving.cookie)).status).toBe(401);
  });
});
