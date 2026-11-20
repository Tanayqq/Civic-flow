import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env';

export interface StorageUploadResult {
  filePath: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
}

export interface PresignedUrlResult {
  uploadUrl: string;
  fileKey: string;
  expiresInSeconds: number;
}

export interface StorageValidationResult {
  valid: boolean;
  error?: string;
}

export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
];

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15MB limit

/**
 * Validates magic bytes against declared MIME type to prevent malicious file extension spoofing.
 */
export function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 4) return false;

  switch (mimeType) {
    case 'image/jpeg':
      // JPEG starts with 0xFF 0xD8 0xFF
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

    case 'image/png':
      // PNG starts with 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );

    case 'image/webp':
      // RIFF....WEBP (Bytes 0-3: 'RIFF', Bytes 8-11: 'WEBP')
      if (buffer.length < 12) return false;
      return (
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
      );

    case 'video/mp4':
      // MP4 starts with 'ftyp' box identifier at byte offset 4
      if (buffer.length < 8) return false;
      return buffer.toString('ascii', 4, 8) === 'ftyp';

    case 'video/webm':
      // WebM/EBML starts with 0x1A 0x45 0xDF 0xA3
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );

    default:
      return false;
  }
}

export interface StorageProvider {
  saveFile(buffer: Buffer, originalFilename: string, mimeType: string): Promise<StorageUploadResult>;
  getSignedUploadUrl(fileKey: string, mimeType: string, expiresInSeconds?: number): Promise<PresignedUrlResult>;
  getSignedDownloadUrl(fileKey: string, expiresInSeconds?: number): Promise<string>;
  getFileStream(filePathOrKey: string): Promise<NodeJS.ReadableStream>;
  getFileBuffer(filePathOrKey: string): Promise<Buffer>;
  writeBuffer(filePathOrKey: string, buffer: Buffer): Promise<void>;
  deleteFile(filePathOrKey: string): Promise<void>;
  validateUpload(fileSize: number, mimeType: string): StorageValidationResult;
}

/**
 * LocalStorageProvider: Kept for local development and offline testing only.
 */
export class LocalStorageProvider implements StorageProvider {
  private baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || path.resolve(process.cwd(), 'uploads');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  validateUpload(fileSize: number, mimeType: string): StorageValidationResult {
    if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
      return {
        valid: false,
        error: `Unsupported file type '${mimeType}'. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      };
    }
    if (fileSize > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File size exceeds ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB maximum limit`,
      };
    }
    return { valid: true };
  }

  async saveFile(buffer: Buffer, originalFilename: string, mimeType: string): Promise<StorageUploadResult> {
    const validation = this.validateUpload(buffer.length, mimeType);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const sanitizedName = originalFilename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filename = `${Date.now()}-${sanitizedName}`;
    const targetPath = path.join(this.baseDir, filename);

    await fs.promises.writeFile(targetPath, buffer);

    return {
      filePath: targetPath,
      fileSize: buffer.length,
      mimeType,
      sha256,
    };
  }

  async getSignedUploadUrl(fileKey: string, mimeType: string, expiresInSeconds = 900): Promise<PresignedUrlResult> {
    const validation = this.validateUpload(0, mimeType);
    if (!validation.valid) {
      throw new Error(validation.error);
    }
    return {
      uploadUrl: `/api/evidence/upload/${fileKey}`,
      fileKey,
      expiresInSeconds,
    };
  }

  async getSignedDownloadUrl(fileKey: string, _expiresInSeconds = 3600): Promise<string> {
    return `/api/evidence/files/${fileKey}`;
  }

  async getFileStream(filePathOrKey: string): Promise<NodeJS.ReadableStream> {
    const resolvedPath = path.isAbsolute(filePathOrKey)
      ? filePathOrKey
      : path.join(this.baseDir, filePathOrKey);
    return fs.createReadStream(resolvedPath);
  }

  async getFileBuffer(filePathOrKey: string): Promise<Buffer> {
    const resolvedPath = path.isAbsolute(filePathOrKey)
      ? filePathOrKey
      : path.join(this.baseDir, filePathOrKey);
    return fs.promises.readFile(resolvedPath);
  }

  async writeBuffer(filePathOrKey: string, buffer: Buffer): Promise<void> {
    const resolvedPath = path.isAbsolute(filePathOrKey)
      ? filePathOrKey
      : path.join(this.baseDir, filePathOrKey);
    const parentDir = path.dirname(resolvedPath);
    if (!fs.existsSync(parentDir)) {
      await fs.promises.mkdir(parentDir, { recursive: true });
    }
    await fs.promises.writeFile(resolvedPath, buffer);
  }

  async deleteFile(filePathOrKey: string): Promise<void> {
    const resolvedPath = path.isAbsolute(filePathOrKey)
      ? filePathOrKey
      : path.join(this.baseDir, filePathOrKey);
    const relative = path.relative(this.baseDir, resolvedPath);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error('Photo path is outside the storage directory');
    }
    try { await fs.promises.unlink(resolvedPath); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}

/**
 * S3StorageProvider: Production-ready S3-compatible storage (Cloudflare R2, AWS S3, Supabase, MinIO)
 * Enforces private buckets, presigned upload/download URLs, and file size/type restrictions.
 */
export class S3StorageProvider implements StorageProvider {
  private s3Client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = env.S3_BUCKET_NAME || 'civicflow-evidence';

    this.s3Client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID || '',
        secretAccessKey: env.S3_SECRET_ACCESS_KEY || '',
      },
    });
  }

  validateUpload(fileSize: number, mimeType: string): StorageValidationResult {
    if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
      return {
        valid: false,
        error: `Unsupported file type '${mimeType}'. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      };
    }
    if (fileSize > MAX_FILE_SIZE_BYTES) {
      return {
        valid: false,
        error: `File size exceeds ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB maximum limit`,
      };
    }
    return { valid: true };
  }

  async getSignedUploadUrl(fileKey: string, mimeType: string, expiresInSeconds = 900): Promise<PresignedUrlResult> {
    const validation = this.validateUpload(0, mimeType);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
      ContentType: mimeType,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: expiresInSeconds });

    return {
      uploadUrl,
      fileKey,
      expiresInSeconds,
    };
  }

  async getSignedDownloadUrl(fileKey: string, expiresInSeconds = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn: expiresInSeconds });
  }

  async saveFile(buffer: Buffer, originalFilename: string, mimeType: string): Promise<StorageUploadResult> {
    const validation = this.validateUpload(buffer.length, mimeType);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const sanitized = originalFilename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const fileKey = `evidence/${Date.now()}-${sanitized}`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
      Body: buffer,
      ContentType: mimeType,
      Metadata: {
        'server-sha256': sha256,
      },
    });

    await this.s3Client.send(command);

    return {
      filePath: fileKey,
      fileSize: buffer.length,
      mimeType,
      sha256,
    };
  }

  async getFileStream(fileKey: string): Promise<NodeJS.ReadableStream> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
    });

    const response = await this.s3Client.send(command);
    return response.Body as unknown as NodeJS.ReadableStream;
  }

  async getFileBuffer(fileKey: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
    });

    const response = await this.s3Client.send(command);
    const body = response.Body;
    if (!body || typeof (body as any)[Symbol.asyncIterator] !== 'function' || (response.ContentLength ?? 0) > MAX_FILE_SIZE_BYTES) {
      (body as any)?.destroy?.();
      throw new Error('Evidence object is unavailable or oversized');
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > MAX_FILE_SIZE_BYTES) {
        (body as any).destroy?.();
        throw new Error('Evidence object is oversized');
      }
      chunks.push(bytes);
    }
    return Buffer.concat(chunks, size);
  }

  async writeBuffer(fileKey: string, buffer: Buffer): Promise<void> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
      Body: buffer,
    });
    await this.s3Client.send(command, { abortSignal: AbortSignal.timeout(15_000) });
  }

  async deleteFile(fileKey: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: fileKey,
    });

    await this.s3Client.send(command, { abortSignal: AbortSignal.timeout(15_000) });
  }
}

/**
 * Storage provider factory selecting provider based on STORAGE_PROVIDER env var.
 */
export function getStorageProvider(): StorageProvider {
  if (env.STORAGE_PROVIDER === 's3') {
    return new S3StorageProvider();
  }
  return new LocalStorageProvider();
}

export const storageProvider: StorageProvider = getStorageProvider();
