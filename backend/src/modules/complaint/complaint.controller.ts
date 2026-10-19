import { Response, NextFunction } from 'express';
import crypto from 'crypto';
import { resolveAuthorityData } from '../authority/authority.controller';
import { storageProvider, verifyMagicBytes, MAX_FILE_SIZE_BYTES } from '../../infrastructure/providers/storage.provider';
import { z } from 'zod';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { ManualHandoffAdapter } from '../../infrastructure/providers/authority.adapter';
import { aiService, MunicipalCategoryEnum, SeverityEnum } from '../../ai';

/**
 * Validates image magic bytes (supports JPEG, PNG, WebP)
 */
export function verifyImageMagicBytes(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF (bytes 0..3) and WEBP (bytes 8..11)
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

const analyzeComplaintSchema = z
  .object({
    text: z.string().min(3, 'Complaint description text is required').max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    description: z.string().min(3).max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    location: z.string().max(500).optional(),
    hasPhoto: z.boolean().default(false),
    photoBase64: z.string().optional(),
  })
  .refine((data) => Boolean(data.text || data.description), {
    message: 'Complaint description is required (text or description field)',
    path: ['text'],
  });

export async function analyzeComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = analyzeComplaintSchema.parse(req.body);
    const complaintText = (validated.text || validated.description)!;

    if (validated.photoBase64 && validated.photoBase64.trim() !== '') {
      // Decode base64 payload
      const cleanBase64 = validated.photoBase64.replace(/^data:image\/[a-z0-9.+_-]+;base64,/i, '').trim();
      const imageBuffer = Buffer.from(cleanBase64, 'base64');

      // Cap decoded image at 5 MB (Rule 7)
      const MAX_DECODED_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
      if (imageBuffer.length > MAX_DECODED_IMAGE_BYTES) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'IMAGE_TOO_LARGE',
            message: `Decoded image exceeds maximum allowed size of 5 MB (${imageBuffer.length} bytes)`,
          },
        });
      }

      // Verify magic bytes: accept only JPEG, PNG, and WebP (Rule 7)
      const detectedFormat = verifyImageMagicBytes(imageBuffer);
      if (!detectedFormat) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_IMAGE_FORMAT',
            message: 'Invalid image format. Only JPEG, PNG, and WebP images are accepted (verified by magic bytes).',
          },
        });
      }
    }

    const classification = await aiService.classifyIssue(complaintText, {
      location: validated.location,
      hasPhoto: validated.hasPhoto,
      photoBase64: validated.photoBase64,
    });

    const draft = classification.category
      ? await aiService.draftComplaint(
          classification.category,
          complaintText,
          validated.location || 'Location not specified',
          classification.severity
        )
      : null;

    return res.json({
      success: true,
      data: {
        classification,
        draft,
        modelUsed: `${aiService.getModelsConfig().fastModel} (fast) + ${aiService.getModelsConfig().draftModel} (draft)`,
      },
    });
  } catch (err) {
    return next(err);
  }
}

const draftComplaintSchema = z
  .object({
    category: MunicipalCategoryEnum,
    text: z.string().min(3, 'Complaint description is required').max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    description: z.string().min(3).max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    location: z.string().max(500).optional(),
    severity: SeverityEnum.default('MEDIUM'),
  })
  .refine((data) => Boolean(data.text || data.description), {
    message: 'Complaint description is required (text or description field)',
    path: ['text'],
  });

export async function draftComplaintController(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = draftComplaintSchema.parse(req.body);
    const complaintText = (validated.text || validated.description)!;

    const draft = await aiService.draftComplaint(
      validated.category,
      complaintText,
      validated.location || 'Location not specified',
      validated.severity
    );

    return res.json({
      success: true,
      data: {
        draft,
        modelUsed: aiService.getModelsConfig().draftModel,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getDuplicates(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const lat = parseFloat(req.query.lat as string);
    const lng = parseFloat(req.query.lng as string);
    const issueType = req.query.issueType as string;

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_QUERY', message: 'lat and lng parameters are required' },
      });
    }

    const nearby = await prisma.complaint.findMany({
      where: {
        status: { in: ['DRAFT', 'READY_TO_FILE', 'FILED_BY_CITIZEN', 'SUBMITTED'] },
        ...(issueType ? { category: { code: issueType } } : {}),
      },
      take: 5,
      include: { category: true },
      orderBy: { created_at: 'desc' },
    });

    return res.json({
      success: true,
      data: {
        duplicates: nearby,
        count: nearby.length,
      },
    });
  } catch (err) {
    return next(err);
  }
}

const createComplaintSchema = z.object({
  categoryId: z.string(),
  description: z.string().min(5, 'Description must be at least 5 characters'),
  locationLat: z.number().finite().min(-90).max(90),
  locationLng: z.number().finite().min(-180).max(180),
  locationAddress: z.string().optional(),
  localBodyId: z.string().optional(),
  wardId: z.string().optional(),
  wardSource: z.enum(['official_polygon', 'citizen_selected', 'unknown']).default('unknown'),
  idempotencyKey: z.string().optional(),
  routingConfidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'MANUAL_CHECK']).default('MANUAL_CHECK'),
});

function generateCivicFlowId(regionCode: string = 'BLR'): string {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `CF-${regionCode}-${year}-${randomPart}`;
}

export async function createComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = createComplaintSchema.parse(req.body);
    const userId = req.user!.userId;
    const idempotencyKey = validated.idempotencyKey || (req.headers['idempotency-key'] as string) || undefined;

    // Requirement (5): Unique idempotency key per user
    if (idempotencyKey) {
      const existing = await prisma.complaint.findUnique({
        where: {
          user_id_idempotency_key: {
            user_id: userId,
            idempotency_key: idempotencyKey,
          },
        },
        include: {
          category: true,
          local_body: true,
          ward: true,
          evidence: true,
          status_history: true,
        },
      });

      if (existing) {
        return res.status(200).json({
          success: true,
          data: { complaint: existing, idempotent_replay: true },
        });
      }
    }

    const civicflowId = generateCivicFlowId('BLR');

    const complaint = await prisma.complaint.create({
      data: {
        civicflow_id: civicflowId,
        user_id: userId,
        category_id: validated.categoryId,
        description: validated.description,
        status: 'DRAFT', // Requirement (3): Doc 07 initial state
        routing_confidence: validated.routingConfidence, // Requirement (3): routing_confidence
        location_lat: validated.locationLat,
        location_lng: validated.locationLng,
        location_address: validated.locationAddress,
        local_body_id: validated.localBodyId,
        ward_id: validated.wardId,
        ward_source: validated.wardSource,
        idempotency_key: idempotencyKey,
        status_history: {
          create: {
            status: 'DRAFT',
            source: 'citizen_reported',
            is_verified: false,
            notes: 'Draft complaint created by citizen',
          },
        },
      },
      include: {
        category: true,
        local_body: true,
        ward: true,
      },
    });

    return res.status(201).json({
      success: true,
      data: { complaint },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listComplaints(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.userId;
    const complaints = await prisma.complaint.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      include: {
        category: true,
        local_body: true,
        ward: true,
        evidence: true,
        status_history: {
          orderBy: { timestamp: 'desc' },
        },
      },
    });

    return res.json({
      success: true,
      data: { complaints },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findFirst({
      where: { id: req.params.id, user_id: req.user!.userId },
      include: {
        category: true,
        local_body: true,
        ward: true,
        evidence: true,
        status_history: {
          orderBy: { timestamp: 'desc' },
        },
      },
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Complaint not found' },
      });
    }

    return res.json({
      success: true,
      data: { complaint },
    });
  } catch (err) {
    return next(err);
  }
}

export async function prepareHandoff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findFirst({
      where: { id: req.params.id, user_id: req.user!.userId },
      include: { category: true, local_body: true, ward: true, evidence: true },
    });
    if (!complaint) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Complaint not found' } });
    const blocked = (code: string, message: string) => res.status(409).json({ success: false, error: { code, message } });
    if (!['DRAFT', 'READY_TO_FILE'].includes(complaint.status)) {
      return blocked('INVALID_COMPLAINT_STATE', 'This complaint cannot be prepared in its current state.');
    }
    if (!complaint.category.active || !Number.isFinite(complaint.location_lat) || Math.abs(complaint.location_lat) > 90 ||
        !Number.isFinite(complaint.location_lng) || Math.abs(complaint.location_lng) > 180) {
      return blocked('INVALID_COMPLAINT', 'Confirm the issue category and location before preparation.');
    }
    if (!complaint.evidence.length) return blocked('EVIDENCE_NOT_FINALIZED', 'Upload and finalize the complaint photo before preparation.');
    // The current schema has no finalized flag: prove every stored object matches its server hash.
    for (const evidence of complaint.evidence) {
      try {
        const bytes = await storageProvider.getFileBuffer(evidence.file_path);
        if (!bytes.length || bytes.length > MAX_FILE_SIZE_BYTES || bytes.length !== evidence.file_size ||
            !verifyMagicBytes(bytes, evidence.mime_type) ||
            crypto.createHash('sha256').update(bytes).digest('hex') !== evidence.server_sha256) {
          return blocked('EVIDENCE_NOT_FINALIZED', 'Complaint evidence is unavailable or not finalized.');
        }
      } catch {
        return blocked('EVIDENCE_NOT_FINALIZED', 'Complaint evidence is unavailable or not finalized.');
      }
    }
    // Never trust client ward IDs or routing confidence; re-resolve persisted coordinates strictly.
    const resolution = await resolveAuthorityData(complaint.location_lat, complaint.location_lng, complaint.category.code, true, true);
    const route = resolution.body.data;
    if (resolution.status !== 200 || !route?.resolved || route.is_unverified ||
        route.routing_confidence !== 'HIGH' || !route.authority || !route.department) {
      return blocked('AUTHORITY_NOT_VERIFIED', 'The responsible authority and coverage need verification. Your complaint remains a draft.');
    }
    const supportsIssue = (value: unknown) => Array.isArray(value) && value.includes(complaint.category.code);
    const channels = (route.channels || []).filter((channel: any) =>
      channel.active && channel.authority_id === route.authority.id && channel.verification_status === 'VERIFIED' &&
      ['source', 'verification_date', 'verified_by'].every(key => typeof channel[key] === 'string' && channel[key].trim()) &&
      supportsIssue(channel.supported_issue_types) && channel.method === 'manual' &&
      typeof channel.endpoint_ref === 'string' && /^https:\/\//i.test(channel.endpoint_ref));
    if (!channels.length) return blocked('CHANNEL_NOT_VERIFIED', 'No verified filing channel is available for this issue. Your complaint remains a draft.');
    const channel = { ...channels[0], authority: route.authority };
    const adapter = new ManualHandoffAdapter();
    const handoffPackage = await adapter.prepareHandoff({ ...complaint, ward: route.ward }, channel);
    // A repeat prepare is a read: do not duplicate state history or regress a filed complaint.
    const updated = complaint.status === 'READY_TO_FILE' ? complaint : await prisma.complaint.update({
      where: { id: complaint.id, status: 'DRAFT' },
      data: { status: 'READY_TO_FILE', routing_confidence: 'HIGH',
        local_body_id: route.local_body?.id || null, ward_id: route.ward?.id || null,
        ward_source: route.ward ? 'official_polygon' : 'unknown',
        status_history: { create: { status: 'READY_TO_FILE', source: 'system', is_verified: false,
          notes: 'Package prepared using verified routing data; no official submission has occurred.' } } },
    });
    return res.json({ success: true, data: { complaint: updated, handoffPackage } });
  } catch (err) { return next(err); }
}

export async function markFiled(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const complaint = await prisma.complaint.findFirst({
      where: { id: req.params.id, user_id: req.user!.userId },
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Complaint not found' },
      });
    }

    if (complaint.status === 'FILED_BY_CITIZEN') return res.json({ success: true, data: { complaint } });
    if (complaint.status !== 'READY_TO_FILE') return res.status(409).json({ success: false,
      error: { code: 'INVALID_COMPLAINT_STATE', message: 'Prepare a verified filing package before recording citizen filing.' } });

    const updated = await prisma.complaint.update({
      where: { id: complaint.id, status: 'READY_TO_FILE' },
      data: {
        status: 'FILED_BY_CITIZEN',
        status_history: {
          create: {
            status: 'FILED_BY_CITIZEN',
            source: 'citizen_reported',
            is_verified: false,
            notes: 'Citizen confirmed filing in official grievance system.',
          },
        },
      },
    });

    return res.json({
      success: true,
      data: { complaint: updated },
    });
  } catch (err) {
    return next(err);
  }
}

export async function addReference(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { reference } = req.body;
    if (!reference || typeof reference !== 'string') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_REFERENCE', message: 'Reference string is required' },
      });
    }

    const complaint = await prisma.complaint.findFirst({ where: { id: req.params.id, user_id: req.user!.userId } });
    if (!complaint) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Complaint not found' } });
    if (complaint.status !== 'FILED_BY_CITIZEN') return res.status(409).json({ success: false,
      error: { code: 'INVALID_COMPLAINT_STATE', message: 'Confirm citizen filing before recording its reference.' } });
    if (!reference.trim() || reference.trim().length > 200) return res.status(400).json({ success: false,
      error: { code: 'INVALID_REFERENCE', message: 'A nonblank reference of at most 200 characters is required' } });
    if (complaint.official_reference === reference.trim()) return res.json({ success: true, data: { complaint } });

    const updated = await prisma.complaint.update({
      where: { id: req.params.id, user_id: req.user!.userId, status: 'FILED_BY_CITIZEN' },
      data: {
        official_reference: reference.trim(),
        status_history: {
          create: {
            status: 'OFFICIAL_REFERENCE_RECORDED',
            source: 'citizen_reported',
            is_verified: false,
            notes: `Citizen entered official reference number: ${reference.trim()}`,
          },
        },
      },
    });

    return res.json({
      success: true,
      data: { complaint: updated },
    });
  } catch (err) {
    return next(err);
  }
}
