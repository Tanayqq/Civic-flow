import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { LocalStorageProvider, MAX_FILE_SIZE_BYTES, S3StorageProvider, verifyMagicBytes } from '../infrastructure/providers/storage.provider';

describe('recognising a file by its first bytes', () => {
  const ascii = (text: string) => Buffer.from(text, 'latin1');
  const files = {
    'image/jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/png': ascii('\x89PNG\r\n\x1a\n'), 'image/webp': ascii('RIFF....WEBP'),
    'video/mp4': ascii('....ftyp'), 'video/webm': Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  };
  it.each(Object.entries(files))('accepts %s only as itself, and not when cut short', (type, bytes) => {
    expect(Object.keys(files).filter(claimed => verifyMagicBytes(bytes, claimed))).toEqual([type]);
    expect(verifyMagicBytes(bytes.subarray(0, -1), type)).toBe(false);
  });
  it('rejects empty files, scripts and unknown types', () => {
    expect(verifyMagicBytes(Buffer.alloc(0), 'image/jpeg')).toBe(false);
    expect(verifyMagicBytes(ascii('<script>alert(1)</script>'), 'image/png')).toBe(false);
    expect(verifyMagicBytes(files['image/jpeg'], 'image/svg+xml')).toBe(false);
  });
});

describe('photo storage on this computer', () => {
  let root = '', store: LocalStorageProvider;
  beforeAll(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'photos-')); store = new LocalStorageProvider(path.join(root, 'uploads')); });
  afterAll(() => { fs.rmSync(root, { recursive: true }); });

  it('returns exactly what was stored, then forgets it after deletion', async () => {
    await store.writeBuffer('evidence/a/photo.jpg', Buffer.from('photo bytes'));
    expect((await store.getFileBuffer('evidence/a/photo.jpg')).toString()).toBe('photo bytes');
    await store.deleteFile('evidence/a/photo.jpg');
    await expect(store.getFileBuffer('evidence/a/photo.jpg')).rejects.toThrow();
    await expect(store.deleteFile('evidence/a/photo.jpg')).resolves.toBeUndefined(); // a repeated account deletion must be able to finish
  });

  it.each(['../secret.txt', '..', '', 'evidence/../../secret.txt'])('refuses to delete outside its folder: "%s"', async target => {
    const outside = path.join(root, 'secret.txt');
    fs.writeFileSync(outside, 'keep me');
    await expect(store.deleteFile(target)).rejects.toThrow('outside the storage directory');
    expect(fs.readFileSync(outside, 'utf8')).toBe('keep me');
  });

  it('accepts a file at the size limit and refuses one byte more, or another type', () => {
    expect(store.validateUpload(MAX_FILE_SIZE_BYTES, 'image/jpeg').valid).toBe(true);
    expect(store.validateUpload(MAX_FILE_SIZE_BYTES + 1, 'image/jpeg')).toMatchObject({ valid: false, error: expect.stringContaining('15MB') });
    expect(store.validateUpload(1, 'application/pdf')).toMatchObject({ valid: false, error: expect.stringContaining('application/pdf') });
  });
});

describe('photo storage in the cloud (no real connection)', () => {
  const store = new S3StorageProvider();
  const answer = (reply: unknown) => vi.spyOn(S3Client.prototype, 'send').mockImplementation(async () => reply as never);
  afterEach(() => { vi.restoreAllMocks(); });

  it('joins a photo that arrives in pieces', async () => {
    answer({ Body: Readable.from([Buffer.from('pho'), Buffer.from('to')]), ContentLength: 5 });
    expect((await store.getFileBuffer('k')).toString()).toBe('photo');
  });
  it('stops reading an oversized object, whether or not it admits its size', async () => {
    answer({ Body: Readable.from([Buffer.from('x')]), ContentLength: MAX_FILE_SIZE_BYTES + 1 });
    await expect(store.getFileBuffer('k')).rejects.toThrow('oversized');
    const lying = Readable.from([Buffer.alloc(MAX_FILE_SIZE_BYTES), Buffer.from('x')]);
    answer({ Body: lying, ContentLength: 1 });
    await expect(store.getFileBuffer('k')).rejects.toThrow('oversized');
    expect(lying.destroyed).toBe(true);
  });
  it('reports a missing body instead of returning an empty photo', async () => {
    answer({});
    await expect(store.getFileBuffer('k')).rejects.toThrow('unavailable');
  });
});
