import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('CSRF Protection for Cookie-Authenticated State-Changing Requests', () => {
  let authCookie: string;
  let authToken: string;
  let testUserId: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `csrf-test-${Date.now()}@example.com`,
        password: 'Password123!',
        name: 'CSRF Tester',
        consentGiven: true,
      });

    testUserId = res.body.data.user.id;
    authToken = res.body.data.token;
    const cookies = res.headers['set-cookie'];
    authCookie = cookies.find((c: string) => c.includes('token=')).split(';')[0];
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it('rejects state-changing POST request with cookie auth when CSRF header is missing (403 Forbidden)', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      // Omit X-Requested-With / X-CSRF-Token
      .send({
        categoryId: 'cat-pothole',
        description: 'Testing CSRF blocking on missing custom header',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CSRF_PROTECTION_REQUIRED');
  });

  it('allows state-changing POST request with cookie auth when X-Requested-With is present', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        categoryId: 'cat-pothole',
        description: 'Testing CSRF allowed with X-Requested-With',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('allows state-changing POST request with cookie auth when X-CSRF-Token is present', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-CSRF-Token', 'csrf-validation-token-abc123')
      .send({
        categoryId: 'cat-pothole',
        description: 'Testing CSRF allowed with X-CSRF-Token',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('allows state-changing POST request with cookie auth when X-CSRF-Protection is present', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-CSRF-Protection', '1')
      .send({
        categoryId: 'cat-pothole',
        description: 'Testing CSRF allowed with X-CSRF-Protection',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('allows safe GET requests with cookie auth without CSRF headers', async () => {
    const res = await request(app)
      .get('/api/me')
      .set('Cookie', authCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('allows state-changing POST with Bearer token authentication without CSRF header', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Authorization', `Bearer ${authToken}`)
      // No Cookie, no CSRF header
      .send({
        categoryId: 'cat-pothole',
        description: 'Testing Bearer token bypasses CSRF check',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
  });

  it('provides GET /api/csrf-token endpoint for client double-submit tokens', async () => {
    const res = await request(app).get('/api/csrf-token');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.csrfToken).toHaveLength(64);
    const cookies = res.headers['set-cookie'];
    expect(cookies.some((c: string) => c.includes('csrf_token='))).toBe(true);
  });
});
