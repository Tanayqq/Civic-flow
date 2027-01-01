import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

// Synthetic accounts only, against the local test database.
const users: string[] = [];
let lastIp = 0;
const freshIp = () => `10.77.${Math.floor(++lastIp / 250)}.${lastIp % 250}, 1.1.1.1`;
const call = (method: 'get' | 'post' | 'put' | 'delete', url: string, cookie = '') =>
  request(app)[method](url).set('X-Forwarded-For', freshIp()).set('X-Requested-With', 'XMLHttpRequest').set('Cookie', cookie);
const guest = async () => {
  const res = await call('post', '/api/auth/guest').send({ consentGiven: true });
  users.push(res.body.data.user.id);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
};
const save = (cookie: string, extra = {}) => call('post', '/api/complaints', cookie)
  .send({ categoryId: 'cat-pothole', description: 'Security test pothole', locationLat: 13.34, locationLng: 77.1, ...extra });
const initPhoto = (cookie: string, complaintId: string) => call('post', '/api/evidence/init', cookie)
  .send({ complaintId, mimeType: 'image/jpeg', fileSize: 100 });
const jpeg = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(text.padEnd(64))]);

describe('security audit regressions', () => {
  let owner = '', other = '', complaintId = '', photoId = '';
  const put = (cookie: string, bytes: Buffer) => call('put', `/api/evidence/${photoId}/upload`, cookie).set('Content-Type', 'image/jpeg').send(bytes);
  const complete = (cookie: string) => call('post', `/api/evidence/${photoId}/complete`, cookie);

  beforeAll(async () => {
    owner = await guest(); other = await guest();
    complaintId = (await save(owner)).body.data.complaint.id;
    photoId = (await initPhoto(owner, complaintId)).body.data.evidence.id;
  });
  afterAll(async () => { await prisma.user.deleteMany({ where: { id: { in: users } } }); });

  it('lets the owner replace a photo until it is finalized, then never again', async () => {
    expect((await put(owner, jpeg('first try'))).status).toBe(200);
    expect((await put(owner, jpeg('final photo'))).status).toBe(200);
    const hash = (await complete(owner)).body.data.server_sha256;
    const swap = await put(owner, jpeg('different photo'));
    expect([swap.status, swap.body.error.code]).toEqual([409, 'EVIDENCE_ALREADY_FINALIZED']);
    // A lost reply makes the app send the same photo again.
    expect((await put(owner, jpeg('final photo'))).status).toBe(200);
    expect((await complete(owner)).body.data.server_sha256).toBe(hash);
  });

  it.each([
    ['get', ''], ['get', '/handoff'], ['get', '/follow-up-pack'], ['post', '/prepare'], ['post', '/mark-filed'],
    ['post', '/reference', { reference: 'R' }], ['post', '/landmark', { landmark: 'x' }], ['post', '/share/revoke'],
    ['post', '/handoff-opened', { channelId: 'x', consent: true }], ['post', '/handoff-link-problem', { channelId: 'x' }],
    ['post', '/follow-ups', { outcome: 'CHECKED', reminderOptIn: false }],
    ['post', '/share', { summary: 'Test summary', area: 'Test area', consent: true }],
  ] as ['get' | 'post', string, object?][])('denies %s complaint%s to another account and to visitors', async (method, suffix, body) => {
    const send = (cookie: string) => call(method, `/api/complaints/${complaintId}${suffix}`, cookie).set('Idempotency-Key', 'k').send(body ?? {});
    const [denied, anonymous] = [await send(other), await send('')];
    expect([denied.status, anonymous.status]).toEqual([404, 401]);
    expect(JSON.stringify([denied.body, anonymous.body])).not.toContain('Security test');
  });

  it('denies photo access and changes to another account and to visitors', async () => {
    for (const [cookie, allowed] of [[other, [403, 404]], ['', [401]]] as [string, number[]][]) {
      const replies = [await call('get', `/api/evidence/${photoId}/content`, cookie), await call('get', `/api/evidence/${photoId}/status`, cookie),
        await put(cookie, jpeg('evil')), await complete(cookie), await initPhoto(cookie, complaintId)];
      for (const reply of replies) expect(allowed).toContain(reply.status);
    }
    expect((await call('get', `/api/evidence/${photoId}/content`, owner)).status).toBe(200);
  });

  it('answers a malformed sign-in email as invalid input, not a server error', async () => {
    for (const email of [{ toString: null }, ['a@b.co'], 5, null]) expect((await call('post', '/api/auth/login').send({ email, password: 'x' })).status).toBe(400);
  });

  it('limits how many photos one account can add in an hour, without affecting others', async () => {
    const flooder = await guest(), id = (await save(flooder)).body.data.complaint.id;
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await initPhoto(flooder, id)).status);
    expect(statuses.filter(s => s === 201)).toHaveLength(30);
    expect(statuses[30]).toBe(429);
    expect((await initPhoto(owner, complaintId)).status).toBe(201);
  });

  it('stops password guessing on one account from many addresses, without affecting others', async () => {
    const email = `guess-${randomUUID()}@example.test`, neighbour = `calm-${randomUUID()}@example.test`, password = 'CivicFlowPass123!';
    for (const address of [email, neighbour]) {
      users.push((await call('post', '/api/auth/register').send({ email: address, password, name: 'Login Tester', consentGiven: true })).body.data.user.id);
    }
    const login = (address: string, secret: string) => call('post', '/api/auth/login').send({ email: address, password: secret });
    expect((await login(email, password)).status).toBe(200);
    const guesses = await Promise.all(Array.from({ length: 50 }, (_, i) => login(email, `wrong-${i}`)));
    expect(guesses.every(r => r.status === 401)).toBe(true);
    expect((await login(email.toUpperCase(), 'wrong-again')).status).toBe(429);
    expect((await login(neighbour, password)).status).toBe(200);
  }, 30_000);

  it('accepts long but sensible text and refuses oversized text', async () => {
    expect((await save(owner, { description: 'x'.repeat(5000), locationAddress: 'y'.repeat(1000) })).status).toBe(201);
    for (const extra of [{ description: 'x'.repeat(5001) }, { locationAddress: 'y'.repeat(1001) }, { idempotencyKey: 'k'.repeat(201) }]) {
      expect((await save(owner, extra)).status).toBe(400);
    }
    expect((await save(owner).set('Idempotency-Key', 'k'.repeat(201))).status).toBe(400);
  });

  it('answers NUL characters with 400, not a server error, but allows the same letters as plain text', async () => {
    const replies = [await save(owner, { description: 'abc\0def' }), await save(owner, { routingAnswers: [{ questionId: 'a\0', value: 'b' }] }),
      await call('get', '/api/authorities/resolve?lat=12.97&lng=77.59&issueType=%00'), await call('get', '/api/complaints/a%00b', owner)];
    expect(replies.map(r => r.status)).toEqual([400, 400, 400, 400]);
    expect((await save(owner, { description: 'The sign reads \\u0000 here' })).status).toBe(201);
  });

  it('treats a deleted account as signed out when saving', async () => {
    const leaver = await guest();
    expect((await call('delete', '/api/me/data', leaver)).status).toBe(200);
    expect((await save(leaver)).status).toBe(401);
  });
});

it('keeps the site out of other sites’ frames', () => {
  const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../frontend/vercel.json'), 'utf8'));
  expect(config.headers[0].source).toBe('/(.*)');
  expect(config.headers[0].headers).toContainEqual({ key: 'X-Frame-Options', value: 'DENY' });
});

it('asks for sign-in on every route that is not deliberately public', async () => {
  const routes: [string, string][] = [];
  const walk = (stack: any[], prefix: string) => stack.forEach(layer => {
    if (layer.route) Object.keys(layer.route.methods).forEach(method => routes.push([method, prefix + layer.route.path]));
    else if (layer.name === 'router') walk(layer.handle.stack, prefix + layer.regexp.source.replace('^', '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/'));
  });
  walk((app as any)._router.stack, '');
  const open: string[] = [];
  for (const [method, route] of routes) {
    const res = await call(method as 'get', route.replace(/:\w+/g, 'x'));
    if (res.status !== 401) open.push(`${method} ${route}`);
  }
  expect(routes.length).toBeGreaterThan(40);
  expect(open.sort()).toEqual([
    'get /api/authorities/', 'get /api/authorities/resolve', 'get /api/authorities/stations', 'get /api/categories', 'get /api/health',
    'get /api/privacy', 'get /api/shared/:token', 'get /health', 'post /api/auth/guest', 'post /api/auth/login', 'post /api/auth/logout',
    'post /api/auth/register', 'post /api/product-metrics',
  ]);
});
