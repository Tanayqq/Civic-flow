import {landmarkSchema} from './landmark';
import {nearbyCases} from './nearby';
import {caseSupport} from './case-guidance';
import { channelEvidenceGates } from '../../scripts/validate-seed-data';
import { finalizedEvidence, actionableChannel } from './assisted-handoff';
import { Response, NextFunction } from 'express';
import { isDeepStrictEqual } from 'util';
import { resolveRoutingData } from '../authority/authority.controller';
import { answerSchema, checkedAnswers } from '../authority/routing-contract';
import { checkRecordErrors } from '../../scripts/validate-seed-data';
import { stationCodeSchema, verifiedStation, requiresStation } from '../authority/station-intake';
import { z } from 'zod';
import { recordServerProblem } from '../../infrastructure/server-problems';
import { prisma } from '../../infrastructure/db';
import { AuthenticatedRequest } from '../../middleware/auth.middleware';
import { verifyMagicBytes } from '../../infrastructure/providers/storage.provider';
import { ManualHandoffAdapter } from '../../infrastructure/providers/authority.adapter';
import { aiService, MunicipalCategoryEnum, SeverityEnum } from '../../ai';

/**
 * Validates image magic bytes (supports JPEG, PNG, WebP)
 */
export function verifyImageMagicBytes(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  return (['jpeg', 'png', 'webp'] as const).find(format => verifyMagicBytes(buffer, `image/${format}`)) ?? null;
}

const analyzeComplaintSchema = z
  .object({
    text: z.string().min(3, 'Complaint description text is required').max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    description: z.string().min(3).max(2000, 'Complaint description must not exceed 2000 characters').optional(),
    location: z.string().max(500).optional(),
    hasPhoto: z.boolean().default(false),
    photoBase64: z.string().optional(),
  })
  .refine((data) => Boolean(data.text || data.description || data.photoBase64?.trim()), {
    message: 'Complaint description or photo is required',
    path: ['text'],
  });

export async function analyzeComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    // The capture screen's description is optional, so a photo alone must still be classified.
    const body = { ...req.body };
    for (const key of ['text', 'description'] as const) {
      if (typeof body[key] === 'string' && body[key].trim() === '') delete body[key];
    }
    const validated = analyzeComplaintSchema.parse(body);
    const complaintText = validated.text || validated.description || '';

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
    // The citizen still gets a 200 and picks a category by hand, so an AI outage is invisible unless recorded here.
    if (classification.source === 'fallback') void recordServerProblem('AI classification', 'AI_FALLBACK_USED');

    const draft = classification.category && complaintText
      ? await aiService.draftComplaint(
          classification.category,
          complaintText,
          validated.location || 'Location not specified',
          classification.severity
        )
      : null;
    if (draft?.source === 'fallback') void recordServerProblem('AI drafting', 'AI_FALLBACK_USED');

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
    if (draft.source === 'fallback') void recordServerProblem('AI drafting', 'AI_FALLBACK_USED');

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

export const getDuplicates=nearbyCases;

const createComplaintSchema = z.object({
  categoryId: z.string(),
  description: z.string().min(5, 'Description must be at least 5 characters').max(5000, 'Description must not exceed 5000 characters'),
  locationLat: z.number().finite().min(-90).max(90),
  locationLng: z.number().finite().min(-180).max(180),
  locationAddress: z.string().max(1000).optional(),
  landmark:landmarkSchema,
  routingAnswers: answerSchema.default([]),
  stationCode:stationCodeSchema.optional(),
  stationName:z.string().trim().min(1).max(200).optional(),
  stationConfirmed:z.boolean().default(false),
  localBodyId: z.string().optional(),
  wardId: z.string().optional(),
  wardSource: z.enum(['official_polygon', 'citizen_selected', 'unknown']).default('unknown'),
  idempotencyKey: z.string().max(200).optional(),
  routingConfidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'MANUAL_CHECK']).default('MANUAL_CHECK'),
});

// Region code comes from the ward the pin falls in; anywhere without ward data is plain IN.
async function regionCodeAt(lat: number, lng: number): Promise<string> {
  try {
    const rows = await prisma.$queryRaw<{ region_code: string }[]>`
      SELECT lb.region_code FROM "Ward" w JOIN "LocalBody" lb ON w.local_body_id = lb.local_body_id
      WHERE w.boundary IS NOT NULL AND ST_Contains(w.boundary, ST_SetSRID(ST_Point(${lng}, ${lat}), 4326)) LIMIT 1`;
    return rows[0]?.region_code || 'IN';
  } catch {
    return 'IN'; // A label must never stop a citizen from saving a complaint.
  }
}

function generateCivicFlowId(regionCode: string): string {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `CF-${regionCode}-${year}-${randomPart}`;
}

export async function createComplaint(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const validated = createComplaintSchema.parse(req.body);
    const category = await prisma.issueCategory.findUnique({where:{category_id:validated.categoryId}});
    if (!category?.active) return res.status(400).json({success:false,error:{code:'INVALID_CATEGORY',message:'Choose an active category'}});
    let clarification;
    try { clarification = checkedAnswers(category.routing_questions, validated.routingAnswers); }
    catch { return res.status(400).json({success:false,error:{code:'INVALID_ROUTING_ANSWERS',message:'Choose valid clarification answers'}}); }
    let station=null;
    if(validated.stationCode || validated.stationConfirmed || validated.stationName){
      if(!validated.stationCode || !validated.stationConfirmed || !requiresStation(clarification))return res.status(400).json({success:false,error:{code:'INVALID_STATION_SELECTION',message:'Confirm the station for this issue'}});
      station=await verifiedStation(validated.stationCode);
      if(!station || station.name!==validated.stationName)return res.status(400).json({success:false,error:{code:'STATION_NOT_VERIFIED',message:'Select and confirm a currently verified station'}});
    }
    const userId = req.user!.userId;
    const idempotencyKey = validated.idempotencyKey || z.string().max(200).optional().parse(req.get('Idempotency-Key')) || undefined;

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
        if (existing.category_id !== validated.categoryId || existing.description !== validated.description ||
            existing.location_lat !== validated.locationLat || existing.location_lng !== validated.locationLng ||
            (existing.location_address ?? '') !== (validated.locationAddress ?? '') ||
            (existing.landmark??null)!==validated.landmark ||
            !isDeepStrictEqual(existing.routing_answers, clarification.snapshots) ||
            (existing.station_code ?? '') !== (station?.station_code ?? '') ||
            (station && (existing.station_confirmation as any)?.name!==station.name)) {
          return res.status(409).json({success:false,error:{code:'IDEMPOTENCY_CONFLICT',message:'This save key belongs to different complaint details'}});
        }
        return res.status(200).json({
          success: true,
          data: { complaint: existing, idempotent_replay: true },
        });
      }
    }

    const civicflowId = generateCivicFlowId(station ? 'IN' : await regionCodeAt(validated.locationLat, validated.locationLng));

    const complaint = await prisma.complaint.create({
      data: {
        civicflow_id: civicflowId,
        user_id: userId,
        category_id: validated.categoryId,
        description: validated.description,
        status: 'DRAFT', // Requirement (3): Doc 07 initial state
        routing_confidence: 'MANUAL_CHECK', // Client confidence never establishes responsibility.
        location_lat: validated.locationLat,
        location_lng: validated.locationLng,
        location_address: validated.locationAddress,
        landmark:validated.landmark,
        routing_answers: clarification.snapshots,
        station_code:station?.station_code,
        station_confirmation:station ? {station_code:station.station_code,name:station.name,
          source:'citizen_reported',confirmed_at:new Date().toISOString()} : undefined,
        local_body_id: null,
        ward_id: null,
        ward_source: 'unknown',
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
  } catch (err: any) {
    // Either the same save arrived twice at once or the random CivicFlow ID is taken. One re-run
    // returns the saved complaint in the first case and draws a new ID in the second.
    if (err?.code === 'P2002' && !res.locals.createRetried) {
      res.locals.createRetried = true;
      return createComplaint(req, res, next);
    }
    // The category was checked above, so a missing parent row means the account was deleted while this session stayed signed in.
    if (err?.code === 'P2003') {
      return res.status(401).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'Invalid or expired authentication session.' } });
    }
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
      data: { complaint: {...complaint,...(await caseSupport(complaint))} },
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
    if (!(await finalizedEvidence(complaint.evidence))) return blocked('EVIDENCE_NOT_FINALIZED', 'Complaint evidence is unavailable or not finalized.');
    // Never trust client ward IDs or routing confidence; re-resolve persisted coordinates strictly.
    const savedAnswers = Array.isArray(complaint.routing_answers) ? complaint.routing_answers as any[] : [];
    let clarification;
    try { clarification = checkedAnswers(complaint.category.routing_questions, savedAnswers.map(answer => ({questionId:answer.questionId,value:answer.value}))); }
    catch { return blocked('STALE_ROUTING_ANSWERS', 'Clarification questions changed; confirm the issue details again.'); }
    if (!isDeepStrictEqual(savedAnswers, clarification.snapshots)) {
      return blocked('STALE_ROUTING_ANSWERS', 'Clarification questions changed; confirm the issue details again.');
    }
    const resolution = await resolveRoutingData(complaint.location_lat, complaint.location_lng, complaint.category.code, clarification.answers, true,
      complaint.station_code && complaint.station_confirmation ? {stationCode:complaint.station_code,confirmed:true} : undefined);
    const route = resolution.body.data;
    const isIntake=route?.resolution_type==='OFFICIAL_INTAKE_CHANNEL';
    const target=isIntake ? route.intake_organisation : route?.authority;
    if (resolution.status !== 200 || !route?.resolved || route.is_unverified || !target ||
        (!isIntake && (route.resolution_type !== 'CONFIRMED_AUTHORITY' || route.routing_confidence !== 'HIGH' || !route.department))) {
      return blocked('AUTHORITY_NOT_VERIFIED', 'The responsible authority and coverage need verification. Your complaint remains a draft.');
    }
    if(isIntake && ((complaint.station_confirmation as any)?.name!==route.station?.name ||
      (complaint.station_confirmation as any)?.station_code!==route.station?.station_code))return blocked('STALE_STATION_CONFIRMATION','Station details changed; confirm the station again.');
    const supportsIssue = (value: unknown) => Array.isArray(value) && value.includes(complaint.category.code);
    const channels = (route.channels || []).filter((channel: any) =>
      actionableChannel(channel) && (isIntake?channelEvidenceGates(channel).intakeScope:channelEvidenceGates(channel).ownership) && channel.active && channel.authority_id === target.id && channel.verification_status === 'VERIFIED' &&
      checkRecordErrors('channel',channel,'channel_id',true).length === 0 &&
      ['source', 'verification_date', 'verified_by'].every(key => typeof channel[key] === 'string' && channel[key].trim()) &&
      supportsIssue(channel.supported_issue_types) && channel.method === 'manual' &&
      typeof channel.endpoint_ref === 'string' && /^https:\/\//i.test(channel.endpoint_ref));
    if (!channels.length) return blocked('CHANNEL_NOT_VERIFIED', 'No verified filing channel is available for this issue. Your complaint remains a draft.');
    const channel = { ...channels[0], authority: target };
    const adapter = new ManualHandoffAdapter();
    const handoffPackage = await adapter.prepareHandoff({ ...complaint, ward: route.ward,resolution_type:route.resolution_type,station:route.station }, channel);
    const routingSnapshot = {resolution_type:route.resolution_type,evidence:route.evidence,citizen_answers:clarification.snapshots,
      channel_id:channel.channel_id,channel_source:channel.source,channel_verification_date:channel.verification_date,
      ...(isIntake?{station:route.station,intake_organisation:route.intake_organisation}:{}),
    };
    // Refresh changed evidence on repeat preparation without duplicating readiness history.
    const updated = complaint.status === 'READY_TO_FILE' ?
      (isDeepStrictEqual(complaint.routing_evidence, routingSnapshot) ? complaint : await prisma.complaint.update({
        where:{id:complaint.id,status:'READY_TO_FILE'},data:{routing_evidence:routingSnapshot},
      })) : await prisma.complaint.update({
      where: { id: complaint.id, status: 'DRAFT' },
      data: { status: 'READY_TO_FILE', routing_confidence: isIntake ? 'MANUAL_CHECK' : 'HIGH',
        routing_evidence: routingSnapshot,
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
