import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../infrastructure/db';

/**
 * GET /api/authorities
 * In production: Returns only VERIFIED authorities; returns 503 NO_AUTHORITIES_CONFIGURED if none are VERIFIED.
 * In dev/staging: Non-VERIFIED records may be used, flagged with is_unverified so the UI can inform the user.
 */
export async function listAuthorities(req: Request, res: Response, next: NextFunction) {
  try {
    const isProduction = process.env.NODE_ENV === 'production';

    // In production, ignore every record that is not VERIFIED
    const authorities = await prisma.authority.findMany({
      where: isProduction ? { verification_status: 'VERIFIED' } : {},
      include: {
        departments: isProduction ? { where: { verification_status: 'VERIFIED' } } : true,
        submission_channels: isProduction ? { where: { verification_status: 'VERIFIED' } } : true,
        local_body: true,
      },
    });

    if (authorities.length === 0) {
      return res.status(503).json({
        success: false,
        error: {
          code: 'NO_AUTHORITIES_CONFIGURED',
          message: isProduction
            ? 'No verified authorities configured in database. Non-verified records are ignored in production.'
            : 'No authorities configured in database. Authority seed data has not been loaded.',
        },
      });
    }

    const mapped = authorities.map((a) => ({
      ...a,
      is_unverified: a.verification_status !== 'VERIFIED',
    }));

    return res.json({
      success: true,
      data: mapped,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Phase 1 / Phase 3 Routing Engine: GET /api/authorities/resolve
 * Resolves responsible authority and ward based on authority data.
 * In production: Ignores every record that is not VERIFIED; returns 503 NO_AUTHORITIES_CONFIGURED if none are verified.
 * In dev/staging: Non-VERIFIED records may be used, flagged as is_unverified with "Authority details are being verified".
 */
export async function resolveAuthority(req: Request, res: Response, next: NextFunction) {
  try {
    const lat = parseFloat(req.query.lat as string);
    const lng = parseFloat(req.query.lng as string);
    const issueType = req.query.issueType as string;

    if (isNaN(lat) || isNaN(lng) || !issueType) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_QUERY', message: 'lat, lng, and issueType query parameters are required' },
      });
    }

    const isProduction = process.env.NODE_ENV === 'production';

    // In production, ignore every record that is not VERIFIED
    if (isProduction) {
      const verifiedAuthorityCount = await prisma.authority.count({
        where: { verification_status: 'VERIFIED' },
      });

      if (verifiedAuthorityCount === 0) {
        return res.status(503).json({
          success: false,
          error: {
            code: 'NO_AUTHORITIES_CONFIGURED',
            message: 'No verified authorities configured in database. Non-verified authority records are ignored in production.',
          },
        });
      }

      // Look up VERIFIED data-driven routing rule
      const rule = await prisma.routingRule.findFirst({
        where: {
          issue_type: issueType,
          verification_status: 'VERIFIED',
          authority: { verification_status: 'VERIFIED' },
        },
        include: {
          authority: {
            include: {
              submission_channels: { where: { verification_status: 'VERIFIED' } },
              local_body: true,
            },
          },
          department: true,
        },
      });

      if (!rule) {
        return res.json({
          success: true,
          phase_status: 'PHASE_1_STUB',
          data: {
            resolved: false,
            routing_confidence: 'MANUAL_CHECK',
            is_unverified: false,
            authority: null,
            department: null,
            local_body: null,
            ward: null,
            channels: [],
            explanation: 'No verified authority routing rule found for this issue type.',
          },
        });
      }

      return res.json({
        success: true,
        phase_status: 'PHASE_1_STUB',
        data: {
          resolved: true,
          routing_confidence: 'HIGH',
          is_unverified: false,
          authority: {
            id: rule.authority.authority_id,
            name: rule.authority.name,
            type: rule.authority.type,
            official_website: rule.authority.official_website,
            verification_status: rule.authority.verification_status,
            is_unverified: false,
          },
          department: rule.department
            ? {
                id: rule.department.department_id,
                name: rule.department.name,
                verification_status: rule.department.verification_status,
                is_unverified: false,
              }
            : null,
          local_body: rule.authority.local_body
            ? {
                id: rule.authority.local_body.local_body_id,
                name: rule.authority.local_body.name,
                region_code: rule.authority.local_body.region_code,
              }
            : null,
          ward: null,
          channels: rule.authority.submission_channels || [],
          explanation: 'Resolved based on verified data-driven routing rules.',
        },
      });
    }

    // In development and staging:
    const totalAuthorityCount = await prisma.authority.count();
    if (totalAuthorityCount === 0) {
      return res.status(503).json({
        success: false,
        error: {
          code: 'NO_AUTHORITIES_CONFIGURED',
          message: 'No authorities configured in database. Authority seed data has not been loaded.',
        },
      });
    }

    // Look up rule (prefer VERIFIED, fallback to UNVERIFIED)
    const rule = await prisma.routingRule.findFirst({
      where: { issue_type: issueType },
      include: {
        authority: {
          include: {
            submission_channels: true,
            local_body: true,
          },
        },
        department: true,
      },
    });

    const sampleWard = await prisma.ward.findFirst({
      where: { local_body_id: 'lb-blr-central' },
    });

    const isUnverified =
      !rule ||
      rule.verification_status !== 'VERIFIED' ||
      rule.authority?.verification_status !== 'VERIFIED' ||
      (rule.department && rule.department.verification_status !== 'VERIFIED');

    return res.json({
      success: true,
      phase_status: 'PHASE_1_STUB',
      data: {
        resolved: !!rule,
        routing_confidence: rule ? 'HIGH' : 'MANUAL_CHECK',
        is_unverified: isUnverified,
        verification_notice: isUnverified ? 'Authority details are being verified' : undefined,
        authority: rule?.authority
          ? {
              id: rule.authority.authority_id,
              name: rule.authority.name,
              type: rule.authority.type,
              official_website: rule.authority.official_website,
              verification_status: rule.authority.verification_status,
              is_unverified: rule.authority.verification_status !== 'VERIFIED',
            }
          : null,
        department: rule?.department
          ? {
              id: rule.department.department_id,
              name: rule.department.name,
              verification_status: rule.department.verification_status,
              is_unverified: rule.department.verification_status !== 'VERIFIED',
            }
          : null,
        local_body: rule?.authority.local_body
          ? {
              id: rule.authority.local_body.local_body_id,
              name: rule.authority.local_body.name,
              region_code: rule.authority.local_body.region_code,
            }
          : null,
        ward: sampleWard
          ? {
              id: sampleWard.ward_id,
              number: sampleWard.number,
              name: sampleWard.name,
              ward_source: 'sample_polygon',
              is_unverified: sampleWard.verification_status !== 'VERIFIED',
            }
          : null,
        channels: rule?.authority?.submission_channels || [],
        explanation: isUnverified
          ? 'Authority details are being verified (development/staging preview).'
          : 'Phase 1 stub: Resolved based on data-driven routing rules. Point-in-polygon GIS verification enabled in Phase 3.',
      },
    });
  } catch (err) {
    return next(err);
  }
}
