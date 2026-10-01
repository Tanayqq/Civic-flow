import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import {
  LocalStorageProvider,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  storageProvider,
} from '../infrastructure/providers/storage.provider';
import { env } from '../config/env';

describe('Pre-Deploy Code Changes Verification (Doc 23)', () => {
  it('GET /health returns 200 with { status: "ok" } without auth (Item 3)', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('CORS allows requests from origins specified in CORS_ORIGINS with credentials (Item 4)', async () => {
    const allowedOrigin = env.CORS_ORIGINS[0] || 'http://localhost:5173';
    const res = await request(app)
      .get('/health')
      .set('Origin', allowedOrigin);

    expect(res.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('CORS allows requests with no Origin header (mobile apps, curl, server-to-server)', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
  });

  it('StorageProvider enforces size limits and allowed MIME types (Item 1)', () => {
    const provider = new LocalStorageProvider();

    // 1. Valid image upload validation
    const validResult = provider.validateUpload(1024 * 1024, 'image/jpeg');
    expect(validResult.valid).toBe(true);

    // 2. Disallowed MIME type
    const invalidTypeResult = provider.validateUpload(1024, 'application/pdf');
    expect(invalidTypeResult.valid).toBe(false);
    expect(invalidTypeResult.error).toContain('Unsupported file type');

    // 3. Oversized file
    const oversizedResult = provider.validateUpload(MAX_FILE_SIZE_BYTES + 1024, 'image/png');
    expect(oversizedResult.valid).toBe(false);
    expect(oversizedResult.error).toContain('File size exceeds');
  });

  it('StorageProvider generates signed upload and download URLs (Item 1)', async () => {
    const fileKey = 'evidence/test-file.jpg';
    const uploadRes = await storageProvider.getSignedUploadUrl(fileKey, 'image/jpeg');
    expect(uploadRes.uploadUrl).toBeDefined();
    expect(uploadRes.fileKey).toBe(fileKey);
    expect(uploadRes.expiresInSeconds).toBeGreaterThan(0);

    const downloadUrl = await storageProvider.getSignedDownloadUrl(fileKey);
    expect(downloadUrl).toBeDefined();
    expect(downloadUrl.length).toBeGreaterThan(5);
  });

  it('LocalStorageProvider saves file with server-computed sha256 hash', async () => {
    const provider = new LocalStorageProvider();
    const testBuffer = Buffer.from('civicflow-predeploy-test-evidence-content');
    const result = await provider.saveFile(testBuffer, 'evidence-photo.jpg', 'image/jpeg');

    expect(result.filePath).toBeDefined();
    expect(result.fileSize).toBe(testBuffer.length);
    expect(result.sha256).toHaveLength(64); // Valid sha256 hex string

    // Cleanup
    await provider.deleteFile(result.filePath);
  });
});
