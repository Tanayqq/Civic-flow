import fs from 'fs';
import path from 'path';

export interface StorageUploadResult {
  filePath: string;
  fileSize: number;
  mimeType: string;
  sha256: string;
}

export interface StorageProvider {
  saveFile(buffer: Buffer, originalFilename: string, mimeType: string): Promise<StorageUploadResult>;
  getFileStream(filePath: string): Promise<NodeJS.ReadableStream>;
  deleteFile(filePath: string): Promise<void>;
}

export class LocalStorageProvider implements StorageProvider {
  private baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || path.resolve(process.cwd(), 'uploads');
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  async saveFile(buffer: Buffer, originalFilename: string, mimeType: string): Promise<StorageUploadResult> {
    const filename = `${Date.now()}-${originalFilename.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
    const targetPath = path.join(this.baseDir, filename);
    await fs.promises.writeFile(targetPath, buffer);

    return {
      filePath: targetPath,
      fileSize: buffer.length,
      mimeType,
      sha256: 'server_sha256_stub_phase1', // Explicit Phase 1 stub per requirement 10
    };
  }

  async getFileStream(filePath: string): Promise<NodeJS.ReadableStream> {
    return fs.createReadStream(filePath);
  }

  async deleteFile(filePath: string): Promise<void> {
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
  }
}
