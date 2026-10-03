import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { ManualHandoffAdapter } from '../../infrastructure/providers/authority.adapter';
import { aiService } from '../../ai';

const analyzeComplaintSchema = z.object({
  text: z.string().min(3, 'Complaint description text is required'),
  location: z.string().optional(),
  hasPhoto: z.boolean().default(false),
});

export async function analyzeComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = analyzeComplaintSchema.parse(req.body);
    const classification = await aiService.classifyIssue(validated.text, {
      location: validated.location,
      hasPhoto: validated.hasPhoto,
    });

    const draft = await aiService.draftComplaint(
      classification.category,
      validated.text,
      validated.location || 'Bengaluru',
      classification.severity
    );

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
  wardSource: z.enum(['official_polygon', 'citizen_selected', 'unknown']).default('citizen_selected'),
  idempotencyKey: z.string().optional(),
  routingConfidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'MANUAL_CHECK']).default('HIGH'),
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
