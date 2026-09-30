import { Response, NextFunction } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';

const initEvidenceSchema = z.object({
  complaintId: z.string(),
  mimeType: z.string(),
  fileSize: z.number().max(10 * 1024 * 1024, 'Max upload size is 10MB'),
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

    // Phase 1 Stub for hashing: computes stub hash
    const serverSha256Stub = crypto.createHash('sha256').update(`stub-seed-${Date.now()}`).digest('hex');

    const evidence = await prisma.evidence.create({
      data: {
        complaint_id: validated.complaintId,
        file_path: `/uploads/evidence-${Date.now()}.jpg`,
        file_size: validated.fileSize,
        mime_type: validated.mimeType,
        client_sha256: validated.clientSha256,
        server_sha256: serverSha256Stub, // Phase 1 stub per requirement 10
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
        uploadUrl: `/api/evidence/${evidence.id}/upload`,
        note: 'Phase 1 stub: Resumable chunked upload and streaming server hashing will be fully implemented in Phase 2.',
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function uploadEvidenceChunk(req: AuthenticatedRequest, res: Response, _next: NextFunction) {
  // Phase 1 upload handler stub
  return res.json({
    success: true,
    phase_status: 'PHASE_1_STUB',
    data: {
      message: 'Upload chunk received (Phase 1 stub)',
      evidenceId: req.params.id,
    },
  });
}
