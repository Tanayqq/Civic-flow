import { Response, NextFunction } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { storageFailureCode } from '../../infrastructure/providers/storage-diagnostics';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import {
  storageProvider,
  verifyMagicBytes,
  MAX_FILE_SIZE_BYTES,
} from '../../infrastructure/providers/storage.provider';

const initEvidenceSchema = z.object({
  complaintId: z.string(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  fileSize: z.number().int().positive().max(5 * 1024 * 1024),
  clientSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  locationSource: z.enum(['live_gps', 'citizen_pinned', 'fallback', 'unknown']).default('live_gps'),
  isLiveCaptured: z.boolean().default(true),
  gpsLat: z.number().finite().min(-90).max(90).optional(),
  gpsLng: z.number().finite().min(-180).max(180).optional(),
  gpsAccuracy: z.number().finite().nonnegative().optional(),
});

export async function initEvidence(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = initEvidenceSchema.parse(req.body);

    const complaint = await prisma.complaint.findFirst({
      where: { id: validated.complaintId, user_id: req.user!.userId },
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Complaint not found or unauthorized' },
      });
    }

    const validation = storageProvider.validateUpload(validated.fileSize, validated.mimeType);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FILE', message: validation.error },
      });
    }

    const fileExt = validated.mimeType.split('/')[1] || 'jpg';
    const fileKey = `evidence/${validated.complaintId}-${crypto.randomUUID()}.${fileExt}`;

    // Initial placeholder until completeEvidenceUpload verifies the uploaded bytes
    const serverSha256Pending = crypto.createHash('sha256').update(`pending-upload-${Date.now()}`).digest('hex');

    const evidence = await prisma.evidence.create({
      data: {
        complaint_id: validated.complaintId,
        file_path: fileKey,
        file_size: validated.fileSize,
        mime_type: validated.mimeType,
        client_sha256: validated.clientSha256,
        server_sha256: serverSha256Pending,
        server_received_at: new Date(),
        location_source: validated.locationSource,
        is_live_captured: validated.isLiveCaptured,
        gps_lat: validated.gpsLat,
        gps_lng: validated.gpsLng,
        gps_accuracy: validated.gpsAccuracy,
      },
    });

    return res.status(201).json({
      success: true,

      data: {
        evidence,
        uploadUrl: `/api/evidence/${evidence.id}/upload`,
        completeUrl: `/api/evidence/${evidence.id}/complete`,
        note: 'Upload binary content to uploadUrl, then invoke completeUrl to verify magic bytes and compute authoritative server_sha256.',
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Authenticated binary proxy for local and private object storage providers.
 */
export async function uploadEvidenceChunk(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const evidence = await prisma.evidence.findUnique({
      where: { id: req.params.id },
      include: { complaint: true },
    });

    if (!evidence) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Evidence not found' } });
    }

    if (evidence.complaint.user_id !== req.user!.userId) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Unauthorized' } });
    }

    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_FILE_SIZE', message: 'Upload a photo up to 5MB' } });
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(evidence.mime_type) || !verifyMagicBytes(buffer, evidence.mime_type)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_MAGIC_BYTES', message: 'Photo content does not match its type' } });
    }
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    if (evidence.client_sha256 && hash !== evidence.client_sha256) {
      return res.status(400).json({ success: false, error: { code: 'EVIDENCE_HASH_MISMATCH', message: 'Photo changed; select it again' } });
    }
    // A finalized photo is the record of what was reported, so it can never be swapped. Retrying the same bytes is fine.
    // An unreadable object means nothing was uploaded yet.
    const stored = await storageProvider.getFileBuffer(evidence.file_path).catch(() => null);
    if (stored && hash !== evidence.server_sha256 && crypto.createHash('sha256').update(stored).digest('hex') === evidence.server_sha256) {
      return res.status(409).json({ success: false, error: { code: 'EVIDENCE_ALREADY_FINALIZED', message: 'This photo is already saved and cannot be replaced' } });
    }
    try {
      const written = await prisma.$transaction(async tx => {
        const owner = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "User" WHERE id=${req.user!.userId} FOR SHARE`;
        if (!owner.length || !await tx.evidence.findUnique({where:{id:evidence.id},select:{id:true}})) return false;
        await storageProvider.writeBuffer(evidence.file_path, buffer);
        return true;
      }, { timeout: 30_000 });
      if (!written) return res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Evidence not found'}});
    }
    catch (error) {
      console.error('[EVIDENCE_STORAGE_WRITE_FAILED]', storageFailureCode(error));
      return res.status(503).json({ success: false, error: { code: 'EVIDENCE_STORAGE_UNAVAILABLE', message: 'Photo storage is unavailable; retry later' } });
    }

    return res.json({
      success: true,
      data: {
        message: 'Upload chunk received and written to storage',
        evidenceId: req.params.id,
        bytesWritten: buffer.length,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/evidence/:id/complete
 * Verifies size and magic bytes against declared MIME type.
 * Computes authoritative SHA-256 and stores it in server_sha256.
 * Deletes object from storage and rejects if validation fails.
 */
export async function completeEvidenceUpload(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const evidence = await prisma.evidence.findUnique({
      where: { id: req.params.id },
      include: { complaint: true },
    });

    if (!evidence) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Evidence not found' },
      });
    }

    if (evidence.complaint.user_id !== req.user!.userId) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Unauthorized access to evidence' },
      });
    }

    // 1. Read object buffer from storage
    let fileBuffer: Buffer;
    try {
      fileBuffer = await storageProvider.getFileBuffer(evidence.file_path);
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPLOAD_NOT_FOUND', message: 'Uploaded file could not be read from storage' },
      });
    }

    // 2. Verify file size
    if (fileBuffer.length === 0 || fileBuffer.length > MAX_FILE_SIZE_BYTES) {
      await storageProvider.deleteFile(evidence.file_path);
      await prisma.evidence.delete({ where: { id: evidence.id } }).catch(() => {});
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_FILE_SIZE',
          message: `File size ${fileBuffer.length} bytes is invalid or exceeds maximum limit`,
        },
      });
    }

    // 3. Verify magic bytes against declared MIME type
    const isMagicValid = verifyMagicBytes(fileBuffer, evidence.mime_type);
    if (!isMagicValid) {
      // Delete object from storage and remove unverified evidence record
      await storageProvider.deleteFile(evidence.file_path);
      await prisma.evidence.delete({ where: { id: evidence.id } }).catch(() => {});
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_MAGIC_BYTES',
          message: `File content magic bytes do not match declared MIME type '${evidence.mime_type}'`,
        },
      });
    }

    // 4. Compute authoritative server SHA-256
    const authoritativeSha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

    // 5. Update evidence record with authoritative hash and timestamp
    const updatedEvidence = await prisma.evidence.update({
      where: { id: evidence.id },
      data: {
        server_sha256: authoritativeSha256,
        file_size: fileBuffer.length,
        server_received_at: new Date(),
      },
    });

    return res.json({
      success: true,
      data: {
        evidence: updatedEvidence,
        valid: true,
        server_sha256: authoritativeSha256,
        fileSize: fileBuffer.length,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/** A database row alone does not prove that its photo was finalized. */
export async function getEvidenceStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const evidence = await prisma.evidence.findUnique({ where: { id: req.params.id }, include: { complaint: true } });
    if (!evidence || evidence.complaint.user_id !== req.user!.userId) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Evidence not found' } });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    let bytes: Buffer;
    try { bytes = await storageProvider.getFileBuffer(evidence.file_path); }
    catch {
      if (req.path.endsWith('/content')) return res.status(409).json({ success: false, error: { code: 'EVIDENCE_UNAVAILABLE', message: 'Photo unavailable' } });
      return res.json({ success: true, data: { status: 'unavailable' } });
    }
    const verified = bytes.length > 0 && bytes.length <= MAX_FILE_SIZE_BYTES && verifyMagicBytes(bytes, evidence.mime_type)
      && crypto.createHash('sha256').update(bytes).digest('hex') === evidence.server_sha256;
    if (req.path.endsWith('/content')) {
      if (!verified) return res.status(409).json({ success: false, error: { code: 'EVIDENCE_NOT_VERIFIED', message: 'Photo not finalized' } });
      res.setHeader('Content-Type', evidence.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(bytes);
    }
    return res.json({ success: true, data: { status: verified ? 'verified' : 'pending',
      ...(verified ? { contentUrl: `/api/evidence/${evidence.id}/content` } : {}) } });
  } catch (err) { return next(err); }
}
