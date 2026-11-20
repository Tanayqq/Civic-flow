import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('No-signup guest session', () => {
  const ids: string[] = [];
  const upgradeEmail = `test-user-guest-${Date.now()}@example.com`;
  const password = 'SecureCitizen2026!Pass';

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ id: { in: ids } }, { email: upgradeEmail }] } });
  });

  const startGuest = async () => {
    const res = await request(app).post('/api/auth/guest').send({ consentGiven: true });
    expect(res.status).toBe(201);
    ids.push(res.body.data.user.id);
    return { user: res.body.data.user, cookie: res.headers['set-cookie'].find((c: string) => c.startsWith('token=')).split(';')[0] };
  };

  it('requires DPDP consent before creating a guest', async () => {
    const res = await request(app).post('/api/auth/guest').send({ consentGiven: false });
    expect(res.status).toBe(400);
  });

  it('creates a guest session that the authenticated API accepts', async () => {
    const { user, cookie } = await startGuest();
    expect(user.role).toBe('guest');
    expect(user.password_hash).toBeUndefined();
    const me = await request(app).get('/api/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.data.user.id).toBe(user.id);
  });

  it('refuses a cross-site style upgrade without the CSRF header', async () => {
    const { cookie } = await startGuest();
    const res = await request(app).post('/api/auth/register').set('Cookie', cookie)
      .send({ email: upgradeEmail, password, name: 'Attacker', consentGiven: true });
    expect(res.status).toBe(403);
    expect(await prisma.user.findUnique({ where: { email: upgradeEmail } })).toBeNull();
  });

  it('upgrades the same guest record on register so drafts carry over', async () => {
    const { user, cookie } = await startGuest();
    const res = await request(app).post('/api/auth/register').set('Cookie', cookie).set('X-Requested-With', 'XMLHttpRequest')
      .send({ email: upgradeEmail, password, name: 'Test Citizen', consentGiven: true });
    expect(res.status).toBe(201);
    expect(res.body.data.user.id).toBe(user.id);
    expect(res.body.data.user.role).toBe('citizen');
    const login = await request(app).post('/api/auth/login').send({ email: upgradeEmail, password });
    expect(login.status).toBe(200);
  });
});

describe('Concurrent guest upgrades', () => {
  const emails = [`test-user-race-a-${Date.now()}@example.com`, `test-user-race-b-${Date.now()}@example.com`];
  let guestId = '';
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { OR: [{ id: guestId }, { email: { in: emails } }] } });
  });

  it('lets only one registration claim a guest; the other gets its own account', async () => {
    const start = await request(app).post('/api/auth/guest').send({ consentGiven: true });
    guestId = start.body.data.user.id;
    const cookie = start.headers['set-cookie'].find((c: string) => c.startsWith('token=')).split(';')[0];
    const reg = (email: string) => request(app).post('/api/auth/register').set('Cookie', cookie).set('X-Requested-With', 'XMLHttpRequest')
      .send({ email, password: 'SecureCitizen2026!Pass', name: 'Race Citizen', consentGiven: true });
    const [a, b] = await Promise.all(emails.map(reg));
    expect([a.status, b.status]).toEqual([201, 201]);
    const ids = [a.body.data.user.id, b.body.data.user.id];
    expect(ids.filter(id => id === guestId)).toHaveLength(1);
    const guestRow = await prisma.user.findUnique({ where: { id: guestId } });
    expect(emails).toContain(guestRow?.email);
  });
});
