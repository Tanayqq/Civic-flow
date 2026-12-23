import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { prisma } from '../infrastructure/db';
import { recordServerProblem, safeRoute, watchServerErrors } from '../infrastructure/server-problems';
import { errorHandler } from '../middleware/error.middleware';
import { app as realApp } from '../app';
import { aiService } from '../ai/index';

const rows = (entity: string) => prisma.auditLog.findMany({ where: { action: 'server_problem', entity } });
const total = async (entity: string) => (await rows(entity)).reduce((n, r) => n + (r.metadata as any).count, 0);

describe('server problem records', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await prisma.auditLog.deleteMany({ where: { action: 'server_problem', entity: { contains: 'problem-test' } } });
  });

  it('keeps route words and removes IDs, tokens, encoded text and query strings', () => {
    expect(safeRoute('POST', '/api/complaints/cmwv0w5hx0000sbgfoo3bdze3/handoff?phone=9876543210')).toBe('POST /api/complaints/:id/handoff');
    expect(safeRoute('GET', '/api/shared/Zk3_aB-9')).toBe('GET /api/shared/:id');
    expect(safeRoute('GET', '/api/location/MG%20Road')).toBe('GET /api/location/:id');
  });

  it('counts repeats without attaching a user', async () => {
    await Promise.all([1, 2, 3].map(() => recordServerProblem('problem-test', 'X')));
    expect(await total('problem-test')).toBe(3);
    const [row] = await rows('problem-test');
    expect(row.user_id).toBeNull();
    expect(Object.keys(row.metadata as object).sort()).toEqual(['code', 'count']);
    expect(Math.abs(Date.now() - row.created_at.getTime())).toBeLessThan(60_000);
  });

  it('records thrown errors and direct 5xx answers, without the error message, and ignores 4xx', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    app.use(watchServerErrors);
    app.get('/problem-test/thrown', (_q, _s, next) => next(Object.assign(new Error('secret 9876543210'), { code: 'DATABASE_ERROR' })));
    app.get('/problem-test/direct', (_q, res) => { res.status(503).json({}); });
    app.get('/problem-test/missing', (_q, res) => { res.status(404).json({}); });
    app.use(errorHandler);
    for (const p of ['thrown', 'direct', 'missing']) await request(app).get(`/problem-test/${p}`);

    await vi.waitFor(async () => {
      expect((await rows('GET /problem-test/thrown'))[0]?.metadata).toEqual({ code: 'DATABASE_ERROR', count: 1 });
      expect((await rows('GET /problem-test/direct'))[0]?.metadata).toEqual({ code: 'HTTP_503', count: 1 });
    });
    expect(await rows('GET /problem-test/missing')).toEqual([]);
  });

  it('never throws when the database is unavailable', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(prisma, '$executeRaw').mockRejectedValue(new Error('postgres://user:secret@host'));
    await expect(recordServerProblem('problem-test', 'X')).resolves.toBeUndefined();
    expect(log.mock.calls.flat().join(' ')).not.toContain('secret');
  });

  it('records an AI outage even though the citizen gets a 200', async () => {
    const guest = await request(realApp).post('/api/auth/guest').send({ consentGiven: true });
    const cookie = guest.headers['set-cookie'][0].split(';')[0];
    try {
      vi.spyOn(aiService, 'classifyIssue').mockResolvedValue(aiService.fallbackVisionClassify());
      const before = await total('AI classification');
      const res = await request(realApp).post('/api/complaints/analyze').set('Cookie', cookie).set('X-Requested-With', 'XMLHttpRequest').send({ text: 'large pothole on the road' });
      expect(res.status).toBe(200);
      await vi.waitFor(async () => expect(await total('AI classification')).toBeGreaterThan(before));
    } finally {
      await prisma.user.delete({ where: { id: guest.body.data.user.id } });
    }
  });
});
