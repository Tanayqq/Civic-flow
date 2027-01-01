import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { app } from '../app';
import { env } from '../config/env';
import { prisma } from '../infrastructure/db';
import { errorHandler } from '../middleware/error.middleware';
import { aiPerUserRateLimiter } from '../middleware/rate-limit.middleware';

const stamp = Date.now();
const register = (email: string) => request(app).post('/api/auth/register')
  .send({ email, password: 'CivicFlowPass123!', name: 'Race Tester', consentGiven: true });

describe('simultaneous requests', () => {
  let cookie = '';
  const email = `race-owner-${stamp}@example.com`, twin = `race-twin-${stamp}@example.com`;
  const create = (description: string, key: string) => request(app).post('/api/complaints')
    .set('Cookie', cookie).set('X-Requested-With', 'XMLHttpRequest').set('Idempotency-Key', key)
    .send({ categoryId: 'cat-pothole', description, locationLat: 13.34, locationLng: 77.1 });

  beforeAll(async () => {
    const res = await register(email);
    cookie = (res.headers['set-cookie'] as unknown as string[]).find(c => c.startsWith('token='))!.split(';')[0];
  });
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(async () => { await prisma.user.deleteMany({ where: { email: { in: [email, twin] } } }); });

  it('saves one complaint when the same save arrives several times at once', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => create('Same pothole saved repeatedly', `race-${stamp}`)));
    expect(results.every(r => [200, 201].includes(r.status))).toBe(true);
    expect(new Set(results.map(r => r.body.data.complaint.id)).size).toBe(1);
  });

  it('picks another CivicFlow ID when the random one is already taken', async () => {
    const real = Math.random;
    let calls = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => (++calls <= 2 ? 0.4242424242 : real()));
    const first = await create('First complaint with this number', `id-a-${stamp}`);
    const second = await create('Second complaint drawing the same number', `id-b-${stamp}`);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.data.complaint.civicflow_id).not.toBe(first.body.data.complaint.civicflow_id);
  });

  it('answers USER_EXISTS, not a server error, when one email registers twice at once', async () => {
    const results = await Promise.all([register(twin), register(twin)]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(results.find(r => r.status === 409)!.body.error.code).toBe('USER_EXISTS');
  });
});

it.each(['P2002', 'P2025'])('reports database conflict %s as a retryable 409 without leaking details', async code => {
  const mini = express();
  mini.get('/', (_req, _res, next) => next(Object.assign(new Error('secret column detail'), { code })));
  mini.use(errorHandler);
  const res = await request(mini).get('/');
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('CONFLICT');
  expect(JSON.stringify(res.body)).not.toContain('secret');
});

it('counts the hourly AI limit per person, not per shared network address', async () => {
  const mini = express();
  mini.use((req: any, _res, next) => { req.user = { userId: req.get('X-Test-User') }; next(); });
  mini.get('/', aiPerUserRateLimiter, (_req, res) => { res.json({ ok: true }); });
  const ask = (user: string) => request(mini).get('/').set('X-Test-User', user);
  for (let i = 0; i < env.AI_RATE_LIMIT_HOURLY; i++) await ask(`heavy-${stamp}`);
  expect((await ask(`heavy-${stamp}`)).status).toBe(429);
  expect((await ask(`neighbour-${stamp}`)).status).toBe(200);
});
