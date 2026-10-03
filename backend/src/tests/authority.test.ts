import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('Authority Configuration & Verification Modes', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  describe('Development & Staging Modes', () => {
    it('GET /api/authorities returns authorities flagged with is_unverified: true', async () => {
      process.env.NODE_ENV = 'test';
      const res = await request(app).get('/api/authorities');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      // All seeded records are UNVERIFIED
      expect(res.body.data[0].is_unverified).toBe(true);
    });

    it('GET /api/authorities/resolve allows unverified records and flags verification_notice', async () => {
      process.env.NODE_ENV = 'test';
      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 12.9716, lng: 77.5946, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolved).toBe(true);
      expect(res.body.data.is_unverified).toBe(true);
      expect(res.body.data.verification_notice).toBe('Authority details are being verified');
    });
  });

  describe('Production Mode Strict Guard', () => {
    it('GET /api/authorities in production ignores non-VERIFIED records and returns 503', async () => {
      process.env.NODE_ENV = 'production';
      const res = await request(app).get('/api/authorities');
      expect(res.status).toBe(503);
      expect(res.body.error?.code).toBe('NO_AUTHORITIES_CONFIGURED');
    });

    it('GET /api/authorities/resolve in production ignores non-VERIFIED records and returns 503', async () => {
      process.env.NODE_ENV = 'production';
      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 12.9716, lng: 77.5946, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(503);
      expect(res.body.error?.code).toBe('NO_AUTHORITIES_CONFIGURED');
    });
  });
});
