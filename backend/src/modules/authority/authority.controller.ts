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
    } else {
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
    }

    // Step 1: Spatial lookup against Ward boundaries (PostGIS ST_Contains)
    // ST_Point arguments are (longitude, latitude) in EPSG:4326
    let matchingWards: any[] = [];
    let wardSpatialError = false;
    try {
      matchingWards = await prisma.$queryRawUnsafe(
        `SELECT w.ward_id, w.local_body_id, w.number, w.name, w.verification_status,
                lb.name as local_body_name, lb.region_code as local_body_region_code, lb.verification_status as local_body_verification_status
         FROM "Ward" w
         JOIN "LocalBody" lb ON w.local_body_id = lb.local_body_id
         WHERE w.boundary IS NOT NULL
           AND ST_Contains(w.boundary, ST_SetSRID(ST_Point($1, $2), 4326))
           ${isProduction ? "AND w.verification_status = 'VERIFIED' AND lb.verification_status = 'VERIFIED'" : ''}
         LIMIT 1`,
        lng,
        lat
      );
    } catch (spatialErr) {
      console.warn('[Authority Controller] Ward spatial query notice:', spatialErr);
      wardSpatialError = true;
    }

    // Step 2: Spatial lookup against ServiceArea boundaries
    let matchingServiceAreas: any[] = [];
    let serviceAreaSpatialError = false;
    try {
      matchingServiceAreas = await prisma.$queryRawUnsafe(
        `SELECT sa.service_area_id, sa.authority_id, sa.name, sa.issue_types, sa.verification_status
         FROM "ServiceArea" sa
         WHERE sa.geometry IS NOT NULL
           AND ST_Contains(sa.geometry, ST_SetSRID(ST_Point($1, $2), 4326))
           ${isProduction ? "AND sa.verification_status = 'VERIFIED'" : ''}
         LIMIT 5`,
        lng,
        lat
      );
    } catch (spatialErr) {
      console.warn('[Authority Controller] ServiceArea spatial query notice:', spatialErr);
      serviceAreaSpatialError = true;
    }

    // Check if any verified coverage boundary exists in the database
    let hasVerifiedCoverage = false;
    try {
      const verifiedCountResult = await prisma.$queryRawUnsafe<any[]>(
        `SELECT (
          (SELECT COUNT(*) FROM "Ward" WHERE boundary IS NOT NULL AND verification_status = 'VERIFIED') +
          (SELECT COUNT(*) FROM "ServiceArea" WHERE geometry IS NOT NULL AND verification_status = 'VERIFIED')
        ) as count`
      );
      hasVerifiedCoverage = Number(verifiedCountResult[0]?.count || 0) > 0;
    } catch (err) {
      console.warn('[Authority Controller] Verified coverage boundary query notice:', err);
    }

    const matchedWard = matchingWards.length > 0 ? matchingWards[0] : null;

    const matchedServiceArea = matchingServiceAreas.find((sa) => {
      try {
        const types = typeof sa.issue_types === 'string' ? JSON.parse(sa.issue_types) : sa.issue_types;
        return Array.isArray(types) && types.includes(issueType);
      } catch {
        return false;
      }
    });

    // Requirement: If either lookup fails and no valid matching coverage is established,
    // return unresolved/MANUAL_CHECK with "Coverage lookup could not be completed; routing needs manual checking."
    // Do not infer outside coverage from incomplete lookup results.
    if (!matchedWard && !matchedServiceArea) {
      if (wardSpatialError || serviceAreaSpatialError) {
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
            explanation: 'Coverage lookup could not be completed; routing needs manual checking.',
          },
        });
      }

      const explanation = hasVerifiedCoverage
        ? 'Location is outside verified coverage boundaries; routing needs manual checking.'
        : 'Coverage could not be verified; routing needs manual checking.';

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
          explanation,
        },
      });
    }

    // Step 3: Find data-driven routing rule matching issueType and covered local_body or authority
    let rule: any = null;
    if (matchedServiceArea) {
      rule = await prisma.routingRule.findFirst({
        where: {
          issue_type: issueType,
          authority_id: matchedServiceArea.authority_id,
          ...(isProduction
            ? {
                verification_status: 'VERIFIED',
                authority: { verification_status: 'VERIFIED' },
                department: { verification_status: 'VERIFIED' },
              }
            : {}),
        },
        include: {
          authority: {
            include: {
              submission_channels: isProduction ? { where: { verification_status: 'VERIFIED' } } : true,
              local_body: true,
            },
          },
          department: true,
        },
      });
    }

    if (!rule && matchedWard) {
      rule = await prisma.routingRule.findFirst({
        where: {
          issue_type: issueType,
          local_body_id: matchedWard.local_body_id,
          ...(isProduction
            ? {
                verification_status: 'VERIFIED',
                authority: { verification_status: 'VERIFIED' },
                department: { verification_status: 'VERIFIED' },
              }
            : {}),
        },
        include: {
          authority: {
            include: {
              submission_channels: isProduction ? { where: { verification_status: 'VERIFIED' } } : true,
              local_body: true,
            },
          },
          department: true,
        },
      });
    }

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
          local_body: matchedWard && (!isProduction || (matchedWard.verification_status === 'VERIFIED' && matchedWard.local_body_verification_status === 'VERIFIED'))
            ? {
                id: matchedWard.local_body_id,
                name: matchedWard.local_body_name,
                region_code: matchedWard.local_body_region_code,
              }
            : null,
          ward: matchedWard && (!isProduction || matchedWard.verification_status === 'VERIFIED')
            ? {
                id: matchedWard.ward_id,
                number: matchedWard.number,
                name: matchedWard.name,
                ward_source: matchedWard.verification_status === 'VERIFIED' ? 'official_polygon' : 'unknown',
              }
            : null,
          channels: [],
          explanation: 'Routing needs manual verification: no matching authority rule found for this issue type.',
        },
      });
    }

    const isGeometrySampleOrUnverified =
      Boolean((matchedWard && matchedWard.verification_status !== 'VERIFIED') ||
      (matchedServiceArea && matchedServiceArea.verification_status !== 'VERIFIED'));

    const isUnverified =
      !isProduction &&
      (isGeometrySampleOrUnverified ||
        rule.verification_status !== 'VERIFIED' ||
        rule.authority?.verification_status !== 'VERIFIED' ||
        (rule.department && rule.department.verification_status !== 'VERIFIED'));

    const verifiedDepartment =
      rule.department && (!isProduction || rule.department.verification_status === 'VERIFIED')
        ? {
            id: rule.department.department_id,
            name: rule.department.name,
            verification_status: rule.department.verification_status,
            is_unverified: rule.department.verification_status !== 'VERIFIED',
          }
        : null;

    const verifiedLocalBody =
      matchedWard && (!isProduction || (matchedWard.verification_status === 'VERIFIED' && matchedWard.local_body_verification_status === 'VERIFIED'))
        ? {
            id: matchedWard.local_body_id,
            name: matchedWard.local_body_name,
            region_code: matchedWard.local_body_region_code,
          }
        : rule.authority.local_body && (!isProduction || rule.authority.local_body.verification_status === 'VERIFIED')
        ? {
            id: rule.authority.local_body.local_body_id,
            name: rule.authority.local_body.name,
            region_code: rule.authority.local_body.region_code,
          }
        : null;

    const verifiedWard =
      matchedWard && (!isProduction || matchedWard.verification_status === 'VERIFIED')
        ? {
            id: matchedWard.ward_id,
            number: matchedWard.number,
            name: matchedWard.name,
            ward_source: matchedWard.verification_status === 'VERIFIED' ? 'official_polygon' : 'unknown',
            is_unverified: matchedWard.verification_status !== 'VERIFIED',
          }
        : null;

    return res.json({
      success: true,
      phase_status: 'PHASE_1_STUB',
      data: {
        resolved: !isGeometrySampleOrUnverified,
        routing_confidence: isUnverified ? 'MANUAL_CHECK' : 'HIGH',
        is_unverified: isUnverified,
        verification_notice: isUnverified ? 'Authority details are being verified' : undefined,
        authority: {
          id: rule.authority.authority_id,
          name: rule.authority.name,
          type: rule.authority.type,
          official_website: rule.authority.official_website,
          verification_status: rule.authority.verification_status,
          is_unverified: rule.authority.verification_status !== 'VERIFIED',
        },
        department: verifiedDepartment,
        local_body: verifiedLocalBody,
        ward: verifiedWard,
        channels: rule.authority.submission_channels || [],
        explanation: isGeometrySampleOrUnverified
          ? 'Coverage could not be verified; routing needs manual checking.'
          : isUnverified
          ? 'Authority details are being verified (development/staging preview).'
          : 'Resolved based on verified municipal jurisdiction boundary.',
      },
    });
  } catch (err) {
    return next(err);
  }
}
