import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../infrastructure/db';

/**
 * Phase 1 Stub: GET /api/authorities/resolve
 * Full PostGIS point-in-polygon routing will be implemented in Phase 3.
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

    // Phase 1 Stub: Look up routing rules and sample local body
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

    return res.json({
      success: true,
      phase_status: 'PHASE_1_STUB',
      data: {
        resolved: !!rule,
        routing_confidence: rule ? 'HIGH' : 'MANUAL_CHECK',
        authority: rule?.authority ? {
          id: rule.authority.authority_id,
          name: rule.authority.name,
          type: rule.authority.type,
          official_website: rule.authority.official_website,
        } : null,
        department: rule?.department ? {
          id: rule.department.department_id,
          name: rule.department.name,
        } : null,
        local_body: rule?.authority.local_body ? {
          id: rule.authority.local_body.local_body_id,
          name: rule.authority.local_body.name,
          region_code: rule.authority.local_body.region_code,
        } : null,
        ward: sampleWard ? {
          id: sampleWard.ward_id,
          number: sampleWard.number,
          name: sampleWard.name,
          ward_source: 'sample_polygon',
        } : null,
        channels: rule?.authority?.submission_channels || [],
        explanation: 'Phase 1 stub: Resolved based on data-driven routing rules. Point-in-polygon GIS verification enabled in Phase 3.',
      },
    });
  } catch (err) {
    return next(err);
  }
}
