import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('Authority Configuration & Verification Modes', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    vi.restoreAllMocks();
  });

  describe('Development & Staging Modes', () => {
    it('GET /api/authorities returns authorities flagged with is_unverified: true', async () => {
      process.env.NODE_ENV = 'test';
      const res = await request(app).get('/api/authorities');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      // Rows may be verified or not depending on what has been reviewed; the flag must match each row's status.
      for(const row of res.body.data)expect(row.is_unverified).toBe(row.verification_status!=='VERIFIED');
    });

    it('GET /api/authorities/resolve never presents sample geometry as confirmed responsibility', async () => {
      process.env.NODE_ENV = 'test';
      // The seeded wards are now verified GBA boundaries, so mark the ward under this point as sample for the check.
      const flipped: { ward_id: string }[] = await prisma.$queryRawUnsafe(
        `UPDATE "Ward" SET verification_status = 'SAMPLE' WHERE verification_status = 'VERIFIED' AND ST_Contains(boundary, ST_SetSRID(ST_MakePoint(77.5946, 12.9716), 4326)) RETURNING ward_id`);
      try {
        const res = await request(app)
          .get('/api/authorities/resolve')
          .query({ lat: 12.9716, lng: 77.5946, issueType: 'pothole_road_damage' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.resolution_type).toBe('NEEDS_MANUAL_CHECK');
        expect(res.body.data.authority).toBeNull();
        // Sample geometry must never be labelled official_polygon or presented as verified coverage
        expect(res.body.data.ward?.ward_source).not.toBe('official_polygon');
        expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
      } finally {
        for (const w of flipped) {
          await prisma.$executeRawUnsafe(`UPDATE "Ward" SET verification_status = 'VERIFIED' WHERE ward_id = $1`, w.ward_id);
        }
      }
    });

    it('GET /api/authorities/resolve distinguishes missing verified coverage (e.g. Tumkur without verified boundary)', async () => {
      process.env.NODE_ENV = 'test';
      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 13.3400, lng: 77.1000, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolved).toBe(false);
      expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
      expect(res.body.data.authority).toBeNull();
      expect(res.body.data.ward).toBeNull();
      expect(res.body.data.local_body).toBeNull();
      expect(res.body.data.explanation).toMatch(/coverage/i);
    });

    it('distinguishes confirmed outside coverage when verified coverage boundaries exist', async () => {
      process.env.NODE_ENV = 'test';
      // Temporarily mark one ward as VERIFIED to simulate verified coverage existing
      await prisma.$executeRawUnsafe(`UPDATE "Ward" SET verification_status = 'VERIFIED' WHERE ward_id = 'ward-blr-111'`);

      try {
        const res = await request(app)
          .get('/api/authorities/resolve')
          .query({ lat: 13.3400, lng: 77.1000, issueType: 'pothole_road_damage' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.resolved).toBe(false);
        expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
        expect(res.body.data.explanation).toBe('Location is outside verified coverage boundaries; routing needs manual checking.');
      } finally {
        await prisma.$executeRawUnsafe(`UPDATE "Ward" SET verification_status = 'SAMPLE' WHERE ward_id = 'ward-blr-111'`);
      }
    });

    it('returns MANUAL_CHECK with incomplete lookup explanation when ward lookup fails and service-area has no match (Requirement 1)', async () => {
      process.env.NODE_ENV = 'test';
      const originalQueryRaw = prisma.$queryRawUnsafe.bind(prisma);

      vi.spyOn(prisma, '$queryRawUnsafe').mockImplementation(async (sql: string, ...args: any[]) => {
        if (typeof sql === 'string' && sql.includes('FROM "Ward"')) {
          throw new Error('Database spatial index failure on Ward table');
        }
        return originalQueryRaw(sql, ...args);
      });

      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 13.3400, lng: 77.1000, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolved).toBe(false);
      expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
      expect(res.body.data.authority).toBeNull();
      expect(res.body.data.ward).toBeNull();
      expect(res.body.data.local_body).toBeNull();
      expect(res.body.data.explanation).toBe('Coverage lookup could not be completed; routing needs manual checking.');
      expect(res.body.data.explanation).not.toContain('outside');
    });

    it('returns MANUAL_CHECK with incomplete lookup explanation when service-area lookup fails and ward has no match (Requirement 2)', async () => {
      process.env.NODE_ENV = 'test';
      const originalQueryRaw = prisma.$queryRawUnsafe.bind(prisma);

      vi.spyOn(prisma, '$queryRawUnsafe').mockImplementation(async (sql: string, ...args: any[]) => {
        if (typeof sql === 'string' && sql.includes('FROM "ServiceArea"')) {
          throw new Error('PostGIS geometry calculation error on ServiceArea table');
        }
        return originalQueryRaw(sql, ...args);
      });

      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 13.3400, lng: 77.1000, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resolved).toBe(false);
      expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
      expect(res.body.data.authority).toBeNull();
      expect(res.body.data.ward).toBeNull();
      expect(res.body.data.local_body).toBeNull();
      expect(res.body.data.explanation).toBe('Coverage lookup could not be completed; routing needs manual checking.');
      expect(res.body.data.explanation).not.toContain('outside');
    });
  });

  describe('Production Mode Strict Guard', () => {
    it('GET /api/authorities in production ignores non-VERIFIED records and returns 503', async () => {
      process.env.NODE_ENV = 'production';
      // Other integration files legitimately create reviewed SAMPLE fixtures concurrently.
      const lookup=vi.spyOn(prisma.authority,'findMany').mockResolvedValue([]);
      const res = await request(app).get('/api/authorities');
      expect(res.status).toBe(503);
      expect(res.body.error?.code).toBe('NO_AUTHORITIES_CONFIGURED');
      expect(lookup).toHaveBeenCalledWith(expect.objectContaining({where:{verification_status:'VERIFIED'}}));
    });

    it('GET /api/authorities/resolve in production returns 503 when nothing verified exists', async () => {
      process.env.NODE_ENV = 'production';
      const lookup=vi.spyOn(prisma.authority,'count').mockResolvedValue(0);
      const wards=vi.spyOn(prisma.ward,'count').mockResolvedValue(0);
      const res = await request(app)
        .get('/api/authorities/resolve')
        .query({ lat: 12.9716, lng: 77.5946, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(503);
      expect(res.body.error?.code).toBe('NO_AUTHORITIES_CONFIGURED');
      expect(lookup).toHaveBeenCalledWith({where:{verification_status:'VERIFIED'}});
      expect(wards).toHaveBeenCalledWith({where:{verification_status:'VERIFIED'}});
    });

    it('with verified wards but no verified authority, production returns the ward and corporation as a manual check', async () => {
      process.env.NODE_ENV = 'production';
      vi.spyOn(prisma.authority,'count').mockResolvedValue(0);
      vi.spyOn(prisma.ward,'count').mockResolvedValue(358);
      const realQuery = prisma.$queryRawUnsafe.bind(prisma);
      const wardSql: string[] = [];
      vi.spyOn(prisma,'$queryRawUnsafe').mockImplementation(async (sql: string, ...args: any[]) => {
        if (sql.includes('FROM "Ward" w')) {
          wardSql.push(sql);
          return [{ ward_id:'ward-gba2025-central-25', local_body_id:'lb-blr-central', number:25, name:'Ashokanagar', verification_status:'VERIFIED',
            source:'https://official.example.invalid/gazette', source_date:'2025-12-08', verification_date:'2026-11-24', verified_by:'Sample Reviewer',
            local_body_name:'Bengaluru Central City Corporation', local_body_region_code:'BLR', local_body_verification_status:'VERIFIED',
            local_body_source:'https://official.example.invalid/gazette', local_body_verification_date:'2026-11-24', local_body_verified_by:'Sample Reviewer' }] as any;
        }
        if (sql.includes('FROM "ServiceArea" sa')) return [] as any;
        return realQuery(sql, ...args);
      });
      vi.spyOn(prisma.routingRule,'findFirst').mockResolvedValue(null);
      const res = await request(app).get('/api/authorities/resolve').query({ lat: 12.9755, lng: 77.6066, issueType: 'pothole_road_damage' });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ resolved:false, routing_confidence:'MANUAL_CHECK', authority:null, channels:[],
        ward:{ id:'ward-gba2025-central-25', number:25, name:'Ashokanagar', ward_source:'official_polygon' },
        local_body:{ id:'lb-blr-central', name:'Bengaluru Central City Corporation' } });
      expect(wardSql[0]).toContain("w.verification_status = 'VERIFIED' AND lb.verification_status = 'VERIFIED'");
    });
  });
});
