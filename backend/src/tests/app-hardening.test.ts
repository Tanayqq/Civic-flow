import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import {
  resetGlobalAiDailyUsageForTesting,
  setGlobalAiDailyUsageForTesting,
} from '../middleware/rate-limit.middleware';
import { verifyImageMagicBytes } from '../modules/complaint/complaint.controller';
import { env } from '../config/env';

describe('App Hardening & AI Endpoints Security Guards', () => {
  let authCookie: string;
  let testUserId: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `hardening-${Date.now()}@example.com`,
        password: 'CivicFlowPass123!',
        name: 'Hardening Tester',
        consentGiven: true,
      });

    testUserId = res.body.data?.user?.id;
    const cookies = res.headers['set-cookie'];
    if (cookies) {
      authCookie = cookies.find((c: string) => c.includes('token=')).split(';')[0];
    }
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  beforeEach(() => {
    resetGlobalAiDailyUsageForTesting();
  });

  describe('1. Global Health Checks', () => {
    it('GET /api/health returns reduced payload { status: "ok" }', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
      // Strictly no extra fields
      expect(res.body.service).toBeUndefined();
      expect(res.body.version).toBeUndefined();
      expect(res.body.phase).toBeUndefined();
      expect(res.body.timestamp).toBeUndefined();
    });

    it('GET /health root health check also returns { status: "ok" }', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });

    it('keeps health checks outside the rate limiter so uptime monitors never get 429', async () => {
      for (const path of ['/health', '/api/health']) {
        const res = await request(app).get(path);
        expect(res.headers['ratelimit-limit']).toBeUndefined();
      }
      const limited = await request(app).get('/api/categories');
      expect(limited.headers['ratelimit-limit']).toBe('100');
    });
  });

  describe('2. CORS Origin Rejection', () => {
    it('returns a clean 403 JSON error for disallowed CORS origin with no stack trace', async () => {
      const res = await request(app)
        .get('/health')
        .set('Origin', 'https://malicious-attacker-site.evil');

      expect(res.status).toBe(403);
      expect(res.body).toEqual({
        success: false,
        error: {
          code: 'FORBIDDEN_ORIGIN',
          message: 'Origin not allowed by CORS',
        },
      });
      // No stack trace in response
      expect(res.body.stack).toBeUndefined();
      expect(res.body.error?.stack).toBeUndefined();
    });
  });

  describe('3. Body Parser Limits (100kb global vs 7mb AI analyze)', () => {
    it('rejects payloads > 100kb on general endpoints with 413 Payload Too Large', async () => {
      // 120 KB string payload
      const largePayload = 'A'.repeat(120 * 1024);

      const res = await request(app)
        .post('/api/complaints/draft')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          category: 'pothole_road_damage',
          text: largePayload,
        });

      expect(res.status).toBe(413);
    });

    it('allows payloads > 100kb (up to 7mb) on POST /api/complaints/analyze', async () => {
      // Create a valid ~200 KB dummy JPEG buffer
      const dummyJpeg = Buffer.alloc(200 * 1024);
      dummyJpeg[0] = 0xff; dummyJpeg[1] = 0xd8; dummyJpeg[2] = 0xff; // JPEG magic bytes
      dummyJpeg[dummyJpeg.length - 2] = 0xff; dummyJpeg[dummyJpeg.length - 1] = 0xd9;

      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          text: 'Pothole on 100ft road near signal',
          location: 'Indiranagar, Bengaluru',
          hasPhoto: true,
          photoBase64: dummyJpeg.toString('base64'),
        });

      // Does NOT return 413 Payload Too Large
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('4. /api/complaints/draft Validation & Caps', () => {
    it('accepts valid category from the 5 known municipal categories', async () => {
      const validCategories = [
        'garbage_dumping',
        'pothole_road_damage',
        'water_leakage_sewage',
        'streetlight_fault',
        'open_manhole',
      ];

      for (const cat of validCategories) {
        const res = await request(app)
          .post('/api/complaints/draft')
          .set('Cookie', authCookie)
          .set('X-Requested-With', 'XMLHttpRequest')
          .send({
            category: cat,
            text: 'Valid test complaint description',
            location: 'Indiranagar, Ward 111',
          });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.draft).toBeDefined();
      }
    });

    it('rejects unknown or invalid category with 400', async () => {
      const res = await request(app)
        .post('/api/complaints/draft')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          category: 'invalid_nonexistent_category',
          text: 'Valid test complaint description',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects description longer than 2000 characters with 400', async () => {
      const overLongDesc = 'A'.repeat(2001);

      const res = await request(app)
        .post('/api/complaints/draft')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          category: 'pothole_road_damage',
          text: overLongDesc,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('5. /api/complaints/analyze Validation, Image Size & Magic Bytes', () => {
    it('caps description at 2000 characters and rejects > 2000 with 400', async () => {
      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          text: 'X'.repeat(2001),
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('classifies a photo when the optional description is left empty', async () => {
      const jpeg = Buffer.alloc(50);
      jpeg[0] = 0xff; jpeg[1] = 0xd8; jpeg[2] = 0xff;
      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ text: '', hasPhoto: true, photoBase64: jpeg.toString('base64') });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.classification).toBeDefined();
      expect(res.body.data.draft).toBeNull();
    });

    it('still rejects a request with neither a description nor a photo', async () => {
      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({ text: '   ', hasPhoto: false });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects decoded image exceeding 5 MB with 400 IMAGE_TOO_LARGE', async () => {
      // 5.1 MB decoded buffer (base64 is ~6.8 MB, fits under 7mb JSON body limit but exceeds 5 MB decoded limit)
      const oversizedBuf = Buffer.alloc(Math.floor(5.1 * 1024 * 1024));
      oversizedBuf[0] = 0xff; oversizedBuf[1] = 0xd8; oversizedBuf[2] = 0xff;

      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          text: 'Large image test',
          hasPhoto: true,
          photoBase64: oversizedBuf.toString('base64'),
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('IMAGE_TOO_LARGE');
    });

    it('accepts only JPEG, PNG, and WebP (verifying magic bytes, not just declared type)', async () => {
      // 1. Valid JPEG (FF D8 FF)
      const validJpeg = Buffer.alloc(50);
      validJpeg[0] = 0xff; validJpeg[1] = 0xd8; validJpeg[2] = 0xff;
      expect(verifyImageMagicBytes(validJpeg)).toBe('jpeg');

      // 2. Valid PNG (89 50 4E 47 0D 0A 1A 0A)
      const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
      expect(verifyImageMagicBytes(validPng)).toBe('png');

      // 3. Valid WebP (RIFF....WEBP)
      const validWebp = Buffer.alloc(16);
      validWebp.write('RIFF', 0, 'ascii');
      validWebp.write('WEBP', 8, 'ascii');
      expect(verifyImageMagicBytes(validWebp)).toBe('webp');

      // 4. Invalid file disguised as image (e.g. PDF or plain text)
      const fakeImage = Buffer.from('%PDF-1.4 Fake disguised payload');
      expect(verifyImageMagicBytes(fakeImage)).toBeNull();

      const res = await request(app)
        .post('/api/complaints/analyze')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          text: 'Pothole on 100ft road',
          hasPhoto: true,
          photoBase64: fakeImage.toString('base64'),
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_IMAGE_FORMAT');
    });
  });

  describe('6. AI Rate Limiting & Global Quota Cap', () => {
    it('returns 429 AI_DAILY_QUOTA_EXCEEDED when system-wide daily cap is reached', async () => {
      // Simulate daily quota already reached
      setGlobalAiDailyUsageForTesting(env.AI_DAILY_GLOBAL_CAP);

      const res = await request(app)
        .post('/api/complaints/draft')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          category: 'pothole_road_damage',
          text: 'Pothole on road',
        });

      expect(res.status).toBe(429);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('AI_DAILY_QUOTA_EXCEEDED');
      expect(res.body.error.message).toMatch(/Daily system-wide AI processing quota/i);
    });

    it('allows requests when daily usage is reset below cap', async () => {
      resetGlobalAiDailyUsageForTesting();

      const res = await request(app)
        .post('/api/complaints/draft')
        .set('Cookie', authCookie)
        .set('X-Requested-With', 'XMLHttpRequest')
        .send({
          category: 'pothole_road_damage',
          text: 'Pothole on road',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
