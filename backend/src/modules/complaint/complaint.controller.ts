import { Response, NextFunction } from 'express';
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
  locationLat: z.number(),
  locationLng: z.number(),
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
      include: {
        category: true,
        local_body: true,
        ward: true,
      },
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Complaint not found' },
      });
    }

    // Default channel: Sahaaya 2.0
    const channel = await prisma.submissionChannel.findFirst({
      where: { active: true, method: 'manual' },
      include: { authority: true },
    }) || {
      authority_id: 'auth-blr-central-corp',
      authority: { name: 'Bengaluru Central City Corporation' },
      method: 'manual',
      endpoint_ref: 'Namma Bengaluru (Sahaaya 2.0) app',
      verification_status: 'UNVERIFIED',
    };

    // Matching phone channel
    const phoneChannel = await prisma.submissionChannel.findFirst({
      where: {
        active: true,
        method: 'phone',
        ...('authority_id' in channel && channel.authority_id ? { authority_id: channel.authority_id } : {}),
      },
    });

    const adapter = new ManualHandoffAdapter();
    const handoffPackage = await adapter.prepareHandoff(complaint, channel);
    if (phoneChannel) {
      handoffPackage.phoneChannel = {
        endpoint_ref: phoneChannel.endpoint_ref,
        verification_status: phoneChannel.verification_status,
      };
    }

    // Transition state to READY_TO_FILE
    const updated = await prisma.complaint.update({
      where: { id: complaint.id },
      data: {
        status: 'READY_TO_FILE',
        status_history: {
          create: {
            status: 'READY_TO_FILE',
            source: 'system',
            is_verified: true,
            notes: 'Filing package prepared for citizen assisted filing.',
          },
        },
      },
    });

    return res.json({
      success: true,
      data: {
        complaint: updated,
        handoffPackage,
      },
    });
  } catch (err) {
    return next(err);
  }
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

    const updated = await prisma.complaint.update({
      where: { id: complaint.id },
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

    const updated = await prisma.complaint.update({
      where: { id: req.params.id },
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
