import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import { storageProvider, verifyMagicBytes } from '../infrastructure/providers/storage.provider';

describe('Evidence Verification & Authoritative Hashing (POST /api/evidence/:id/complete)', () => {
  let authCookie: string;
  let testUserId: string;
  let testComplaintId: string;

  beforeAll(async () => {
    // Register test user
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        email: `evidence-test-${Date.now()}@example.com`,
        password: 'CivicFlowPass123!',
        name: 'Evidence Tester',
        consentGiven: true,
      });

    testUserId = regRes.body.data.user.id;
    const cookies = regRes.headers['set-cookie'];
    authCookie = cookies.find((c: string) => c.includes('token=')).split(';')[0];

    // Create a complaint for evidence testing
    const compRes = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        categoryId: 'cat-pothole',
        description: 'Test complaint for evidence completion verification',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    testComplaintId = compRes.body.data.complaint.id;
  });

  afterAll(async () => {
    if (testComplaintId) {
      await prisma.complaint.delete({ where: { id: testComplaintId } }).catch(() => {});
    }
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it('verifies magic bytes correctly for valid and invalid file buffers', () => {
    // 1. Valid JPEG buffer (starts with FF D8 FF)
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    expect(verifyMagicBytes(validJpeg, 'image/jpeg')).toBe(true);

    // 2. Valid PNG buffer (starts with 89 50 4E 47 0D 0A 1A 0A)
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    expect(verifyMagicBytes(validPng, 'image/png')).toBe(true);

    // 3. Fake image (plain text / script pretending to be image/jpeg)
    const fakeImage = Buffer.from('<html><body><script>alert(1)</script></body></html>');
    expect(verifyMagicBytes(fakeImage, 'image/jpeg')).toBe(false);
    expect(verifyMagicBytes(fakeImage, 'image/png')).toBe(false);
  });

  it('completes valid image upload: computes authoritative server_sha256 and marks valid', async () => {
    // 1. Init evidence
    const initRes = await request(app)
      .post('/api/evidence/init')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        complaintId: testComplaintId,
        mimeType: 'image/jpeg',
        fileSize: 1024,
        locationSource: 'live_gps',
        isLiveCaptured: true,
      });

    expect(initRes.status).toBe(201);
    const evidenceId = initRes.body.data.evidence.id;

    // 2. Upload valid JPEG binary (FF D8 FF ...)
    const validJpegBuffer = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
      Buffer.alloc(500, 0xaa),
    ]);

    const uploadRes = await request(app)
      .put(`/api/evidence/${evidenceId}/upload`)
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/jpeg')
      .send(validJpegBuffer);

    expect(uploadRes.status).toBe(200);

    // 3. Call POST /api/evidence/:id/complete
    const completeRes = await request(app)
      .post(`/api/evidence/${evidenceId}/complete`)
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest');

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.success).toBe(true);
    expect(completeRes.body.data.valid).toBe(true);
    expect(completeRes.body.data.server_sha256).toHaveLength(64);
    expect(completeRes.body.data.fileSize).toBe(validJpegBuffer.length);

    // Verify stored in DB
    const dbEvidence = await prisma.evidence.findUnique({ where: { id: evidenceId } });
    expect(dbEvidence).not.toBeNull();
    expect(dbEvidence!.server_sha256).toBe(completeRes.body.data.server_sha256);
    const status = await request(app).get(`/api/evidence/${evidenceId}/status`).set('Cookie', authCookie);
    expect(status.body.data.status).toBe('verified');
    const content = await request(app).get(`/api/evidence/${evidenceId}/content`).set('Cookie', authCookie);
    expect(content.status).toBe(200);
    expect(Buffer.compare(content.body, validJpegBuffer)).toBe(0);
    expect((await request(app).get(`/api/evidence/${evidenceId}/content`)).status).toBe(401);
  });

  it('distinguishes pending bytes and unavailable storage from verified evidence', async () => {
    const initialized = await request(app).post('/api/evidence/init').set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').send({ complaintId: testComplaintId, mimeType: 'image/jpeg', fileSize: 4 });
    const id = initialized.body.data.evidence.id;
    expect(initialized.body.data.uploadUrl).toBe(`/api/evidence/${id}/upload`);
    const unavailable = await request(app).get(`/api/evidence/${id}/status`).set('Cookie', authCookie);
    expect(unavailable.body.data.status).toBe('unavailable');
    await request(app).put(`/api/evidence/${id}/upload`).set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').set('Content-Type', 'image/jpeg').send(Buffer.from([255,216,255,0]));
    const pending = await request(app).get(`/api/evidence/${id}/status`).set('Cookie', authCookie);
    expect(pending.body.data).toEqual({ status: 'pending' });
    const preview = await request(app).get(`/api/evidence/${id}/content`).set('Cookie', authCookie);
    expect(preview.status).toBe(409);
  });

  it('rejects oversized init and binary content different from the declared photo hash', async () => {
    const oversized = await request(app).post('/api/evidence/init').set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').send({ complaintId: testComplaintId, mimeType: 'image/jpeg', fileSize: 5 * 1024 * 1024 + 1 });
    expect(oversized.status).toBe(400);
    const initialized = await request(app).post('/api/evidence/init').set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').send({ complaintId: testComplaintId, mimeType: 'image/jpeg', fileSize: 4, clientSha256: 'a'.repeat(64) });
    const upload = await request(app).put(`/api/evidence/${initialized.body.data.evidence.id}/upload`).set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').set('Content-Type', 'image/jpeg').send(Buffer.from([255,216,255,0]));
    expect(upload.status).toBe(400);
    expect(upload.body.error.code).toBe('EVIDENCE_HASH_MISMATCH');
  });

  it('rejects fake image: detects magic bytes mismatch, deletes object from storage, and rejects (400)', async () => {
    // 1. Init evidence claiming to be image/jpeg
    const initRes = await request(app)
      .post('/api/evidence/init')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        complaintId: testComplaintId,
        mimeType: 'image/jpeg',
        fileSize: 512,
        locationSource: 'live_gps',
        isLiveCaptured: true,
      });

    expect(initRes.status).toBe(201);
    const evidenceId = initRes.body.data.evidence.id;
    const filePath = initRes.body.data.evidence.file_path;

    // 2. Upload fake image: plain text pretending to be JPEG
    const fakeBuffer = Buffer.from('This is a text file, not a real JPEG image!');

    const uploadRes = await request(app)
      .put(`/api/evidence/${evidenceId}/upload`)
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Content-Type', 'image/jpeg')
      .send(fakeBuffer);

    expect(uploadRes.status).toBe(400);
    expect(uploadRes.body.error.code).toBe('INVALID_MAGIC_BYTES');
    await storageProvider.writeBuffer(filePath, fakeBuffer);

    // 3. Complete evidence upload -> must detect spoofed file and reject
    const completeRes = await request(app)
      .post(`/api/evidence/${evidenceId}/complete`)
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest');

    expect(completeRes.status).toBe(400);
    expect(completeRes.body.success).toBe(false);
    expect(completeRes.body.error.code).toBe('INVALID_MAGIC_BYTES');

    // 4. Verify file was deleted from storage and DB
    const dbEvidence = await prisma.evidence.findUnique({ where: { id: evidenceId } });
    expect(dbEvidence).toBeNull(); // Cleaned up

    // Verify storage file deleted
    let fileStillExists = false;
    try {
      await storageProvider.getFileBuffer(filePath);
      fileStillExists = true;
    } catch {
      fileStillExists = false;
    }
    expect(fileStillExists).toBe(false);
  });
});
