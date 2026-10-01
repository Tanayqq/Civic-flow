import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('Auth & DPDP Consent API', () => {
  const testEmail = `test-user-${Date.now()}@example.com`;
  const testPassword = 'Password123!';
  let authCookie: string;

  beforeAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { contains: 'test-user-' } },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { contains: 'test-user-' } },
    });
  });

  it('rejects registration if DPDP informed consent is not granted', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: testEmail,
        password: testPassword,
        name: 'Test Citizen',
        consentGiven: false,
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('registers user and issues httpOnly cookie when consent is granted', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: testEmail,
        password: testPassword,
        name: 'Test Citizen',
        consentGiven: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
    expect(res.body.data.user.consent_version).toBe('dpdp_2023_v1');

    // Requirement (6): httpOnly cookie header
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const tokenCookie = cookies.find((c: string) => c.includes('token='));
    expect(tokenCookie).toBeDefined();
    expect(tokenCookie).toContain('HttpOnly');
    authCookie = tokenCookie.split(';')[0];
  });

  it('logs in registered user with credentials and returns httpOnly cookie', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testEmail,
        password: testPassword,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const cookies = res.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies[0]).toContain('HttpOnly');
  });

  it('authenticates user session with cookie via GET /api/auth/me', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', authCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmail);
  });

  it('supports deletion-ready account erasure via DELETE /api/me/data (Requirement 7)', async () => {
    const res = await request(app)
      .delete('/api/me/data')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify record is gone from DB
    const deleted = await prisma.user.findUnique({
      where: { email: testEmail },
    });
    expect(deleted).toBeNull();
  });
});
