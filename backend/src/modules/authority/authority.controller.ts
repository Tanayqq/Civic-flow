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
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const issueType = req.query.issueType;
    if (typeof req.query.lat !== 'string' || !req.query.lat.trim() ||
        typeof req.query.lng !== 'string' || !req.query.lng.trim() ||
        !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 ||
        typeof issueType !== 'string' || !issueType.trim()) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_QUERY', message: 'Valid lat, lng, and issueType are required' } });
    }
    const result = await resolveAuthorityData(lat, lng, issueType, process.env.NODE_ENV === 'production');
    return res.status(result.status).json(result.body);
  } catch (err) {
    return next(err);
  }
}

export async function resolveAuthorityData(lat: number, lng: number, issueType: string, isProduction: boolean, strictHandoff = false): Promise<{ status: number; body: any }> {
    // In production, ignore every record that is not VERIFIED
    if (isProduction) {
      const verifiedAuthorityCount = await prisma.authority.count({
        where: { verification_status: 'VERIFIED' },
      });

      if (verifiedAuthorityCount === 0) {
        return { status: 503, body: {
          success: false,
          error: {
            code: 'NO_AUTHORITIES_CONFIGURED',
            message: 'No verified authorities configured in database. Non-verified authority records are ignored in production.',
          },
        } };
      }
    } else {
      const totalAuthorityCount = await prisma.authority.count();
      if (totalAuthorityCount === 0) {
        return { status: 503, body: {
          success: false,
          error: {
            code: 'NO_AUTHORITIES_CONFIGURED',
            message: 'No authorities configured in database. Authority seed data has not been loaded.',
          },
        } };
      }
    }

    // Step 1: Spatial lookup against Ward boundaries (PostGIS ST_Contains)
    // ST_Point arguments are (longitude, latitude) in EPSG:4326
    let matchingWards: any[] = [];
    let wardSpatialError = false;
    try {
      matchingWards = await prisma.$queryRawUnsafe(
        `SELECT w.ward_id, w.local_body_id, w.number, w.name, w.verification_status, w.source, w.source_date, w.verified_by,
                lb.name as local_body_name, lb.region_code as local_body_region_code, lb.verification_status as local_body_verification_status, lb.source as local_body_source, lb.verification_date as local_body_verification_date, lb.verified_by as local_body_verified_by
         FROM "Ward" w
         JOIN "LocalBody" lb ON w.local_body_id = lb.local_body_id
         WHERE w.boundary IS NOT NULL
           AND ST_Contains(w.boundary, ST_SetSRID(ST_Point($1, $2), 4326))
           ${isProduction ? "AND w.verification_status = 'VERIFIED' AND lb.verification_status = 'VERIFIED'" : ''}
         LIMIT 2`,
        lng,
        lat
      );
    } catch (spatialErr) {
      console.warn('[AUTHORITY_LOOKUP_FAILED]', 'WARD_SPATIAL_QUERY');
      wardSpatialError = true;
    }

    // Step 2: Spatial lookup against ServiceArea boundaries
    let matchingServiceAreas: any[] = [];
    let serviceAreaSpatialError = false;
    try {
      matchingServiceAreas = await prisma.$queryRawUnsafe(
        `SELECT sa.service_area_id, sa.authority_id, sa.name, sa.issue_types, sa.verification_status, sa.source, sa.verification_date, sa.verified_by
         FROM "ServiceArea" sa
         WHERE sa.geometry IS NOT NULL
           AND ST_Contains(sa.geometry, ST_SetSRID(ST_Point($1, $2), 4326))
           ${isProduction ? "AND sa.verification_status = 'VERIFIED'" : ''}
         LIMIT 100`,
        lng,
        lat
      );
    } catch (spatialErr) {
      console.warn('[AUTHORITY_LOOKUP_FAILED]', 'SERVICE_AREA_SPATIAL_QUERY');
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
      console.warn('[AUTHORITY_LOOKUP_FAILED]', 'COVERAGE_QUERY');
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
        return { status: 200, body: {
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
        } };
      }

      const explanation = hasVerifiedCoverage
        ? 'Location is outside verified coverage boundaries; routing needs manual checking.'
        : 'Coverage could not be verified; routing needs manual checking.';

      return { status: 200, body: {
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
      } };
    }

    const unresolved = (explanation: string) => ({ status: 200, body: { success: true, data: {
      resolved: false, routing_confidence: 'MANUAL_CHECK', authority: null, department: null,
      channels: [], ward: null, local_body: null, explanation,
    } } });
    if (strictHandoff && (wardSpatialError || serviceAreaSpatialError)) {
      return unresolved('Coverage lookup could not be completed; routing needs manual checking.');
    }
    const relevantAreas = matchingServiceAreas.filter(sa => {
      try { const types = typeof sa.issue_types === 'string' ? JSON.parse(sa.issue_types) : sa.issue_types;
        return Array.isArray(types) && types.includes(issueType);
      } catch { return false; }
    });
    if (strictHandoff && (matchingWards.length > 1 || relevantAreas.length > 1 || matchingServiceAreas.length >= 100)) {
      return unresolved('Overlapping coverage needs manual responsibility verification.');
    }
    let ambiguousRule = false;
    const findRule = async (args: any) => {
      if (!strictHandoff) return prisma.routingRule.findFirst(args);
      const rules = await prisma.routingRule.findMany({ ...args, where: { ...args.where, condition: 'default' }, take: 2 });
      ambiguousRule = rules.length > 1;
      return rules[0] || null;
    };
    // Step 3: Find data-driven routing rule matching issueType and covered local_body or authority
    let rule: any = null;
    if (matchedServiceArea) {
      rule = await findRule({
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

    if (strictHandoff && matchedServiceArea && !rule) return unresolved('Service-area responsibility needs manual verification.');

    if (!rule && matchedWard) {
      rule = await findRule({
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

    if (ambiguousRule) return unresolved('Multiple routing rules need manual responsibility verification.');

    if (!rule) {
      return { status: 200, body: {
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
      } };
    }

    if (strictHandoff) {
      const hasEvidence = (record: any, dateField = 'verification_date') =>
        record?.verification_status === 'VERIFIED' &&
        ['source', dateField, 'verified_by'].every(key => typeof record[key] === 'string' && record[key].trim());
      const coverage = matchedServiceArea || matchedWard;
      const coverageVerified = hasEvidence(coverage, matchedServiceArea ? 'verification_date' : 'source_date');
      const bodyVerified = matchedServiceArea || (matchedWard?.local_body_verification_status === 'VERIFIED' &&
        matchedWard.local_body_source?.trim() && matchedWard.local_body_verification_date?.trim() && matchedWard.local_body_verified_by?.trim());
      if (!coverageVerified || !bodyVerified || !hasEvidence(rule) || !hasEvidence(rule.authority) || !hasEvidence(rule.department) ||
          (rule.authority.local_body && !hasEvidence(rule.authority.local_body)) ||
          !Array.isArray(rule.department.supported_issue_types) || !rule.department.supported_issue_types.includes(issueType)) {
        return unresolved('Responsibility and coverage evidence require manual verification.');
      }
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

    return { status: 200, body: {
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
    } };
}
