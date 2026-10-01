import { Response, NextFunction } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import {
  storageProvider,
  verifyMagicBytes,
  MAX_FILE_SIZE_BYTES,
} from '../../infrastructure/providers/storage.provider';

const initEvidenceSchema = z.object({
  complaintId: z.string(),
  mimeType: z.string(),
  fileSize: z.number().max(MAX_FILE_SIZE_BYTES, `Max upload size is ${MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB`),
  clientSha256: z.string().optional(),
  locationSource: z.enum(['live_gps', 'citizen_pinned', 'fallback', 'unknown']).default('live_gps'),
  isLiveCaptured: z.boolean().default(true),
  gpsLat: z.number().optional(),
  gpsLng: z.number().optional(),
  gpsAccuracy: z.number().optional(),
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
    const fileKey = `evidence/${validated.complaintId}-${Date.now()}.${fileExt}`;
    const presigned = await storageProvider.getSignedUploadUrl(fileKey, validated.mimeType);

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
      phase_status: 'PHASE_1_STUB',
      data: {
        evidence,
        uploadUrl: presigned.uploadUrl,
        expiresInSeconds: presigned.expiresInSeconds,
        completeUrl: `/api/evidence/${evidence.id}/complete`,
        note: 'Upload binary content to uploadUrl, then invoke completeUrl to verify magic bytes and compute authoritative server_sha256.',
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Direct file upload handler for local development and testing.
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

    const buffer = Buffer.isBuffer(req.body)
      ? req.body
      : typeof req.body === 'string'
      ? Buffer.from(req.body)
      : Buffer.from(JSON.stringify(req.body));

    await storageProvider.writeBuffer(evidence.file_path, buffer);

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
