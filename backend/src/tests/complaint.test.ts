import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';

describe('Complaint & Assisted Filing Engine (Phase 1)', () => {
  let authCookie: string;
  let testUserId: string;

  beforeAll(async () => {
    // Create test user
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `complaint-test-${Date.now()}@example.com`,
        password: 'CivicFlowPass123!',
        name: 'Citizen Tester',
        consentGiven: true,
      });

    testUserId = res.body.data.user.id;
    const cookies = res.headers['set-cookie'];
    authCookie = cookies.find((c: string) => c.includes('token=')).split(';')[0];
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it('fetches data-driven issue categories', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.categories.length).toBeGreaterThan(0);
    const pothole = res.body.data.categories.find((c: any) => c.code === 'pothole_road_damage');
    expect(pothole).toBeDefined();
    expect(pothole.name_kn).toBeDefined();
  });

  it('returns typed manual check for unverified routing data', async () => {
    const res = await request(app).get('/api/authorities/resolve?lat=12.9716&lng=77.5946&issueType=pothole_road_damage');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.resolution_type).toBe('NEEDS_MANUAL_CHECK');
    expect(res.body.data.routing_confidence).toBe('MANUAL_CHECK');
    expect(res.body.data.authority).toBeNull();
  });

  it('creates complaint with Tumkur coordinates without fabricating ward, authority, or local body IDs (Requirement 6)', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        categoryId: 'cat-pothole',
        description: 'Road hazard in Tumkur district',
        locationLat: 13.3400,
        locationLng: 77.1000,
        locationAddress: '13.34000, 77.10000',
        wardSource: 'unknown',
        routingConfidence: 'MANUAL_CHECK',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const complaint = res.body.data.complaint;
    expect(complaint.location_lat).toBe(13.3400);
    expect(complaint.location_lng).toBe(77.1000);
    expect(complaint.civicflow_id).toMatch(/^CF-IN-\d{4}-\d{6}$/); // no ward data here, so no city code
    expect(complaint.ward_id).toBeNull();
    expect(complaint.local_body_id).toBeNull();
    expect(complaint.ward_source).toBe('unknown');
    expect(complaint.routing_confidence).toBe('MANUAL_CHECK');

    // Verify in database that no fabricated IDs were saved
    const dbComplaint = await prisma.complaint.findUnique({
      where: { id: complaint.id },
    });
    expect(dbComplaint?.ward_id).toBeNull();
    expect(dbComplaint?.local_body_id).toBeNull();
    expect(dbComplaint?.ward_source).toBe('unknown');
  });

  it('creates draft complaint with doc 07 state DRAFT and routing_confidence (Requirement 3)', async () => {
    const res = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        categoryId: 'cat-pothole',
        description: 'Large deep pothole on main road causing hazard.',
        locationLat: 12.9716,
        locationLng: 77.5946,
        locationAddress: 'MG Road, Bengaluru',
        routingConfidence: 'HIGH',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const complaint = res.body.data.complaint;
    expect(complaint.status).toBe('DRAFT');
    expect(complaint.routing_confidence).toBe('MANUAL_CHECK');
    expect(complaint.civicflow_id).toMatch(/^CF-BLR-\d{4}-\d{6}$/);
  });

  it('enforces unique idempotency keys per user (Requirement 5)', async () => {
    const idempotencyKey = `idem-key-${Date.now()}`;

    // First call
    const res1 = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Idempotency-Key', idempotencyKey)
      .send({
        categoryId: 'cat-pothole',
        description: 'Pothole submitted with idempotency key.',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res1.status).toBe(201);
    const id1 = res1.body.data.complaint.id;

    // Second call with same idempotency key
    const res2 = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Idempotency-Key', idempotencyKey)
      .send({
        categoryId: 'cat-pothole',
        description: 'Pothole submitted with idempotency key.',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    expect(res2.status).toBe(200);
    expect(res2.body.data.idempotent_replay).toBe(true);
    expect(res2.body.data.complaint.id).toBe(id1);
  });

  it('initializes evidence with client_sha256, server_sha256, server_received_at, location_source (Requirement 4 & 10)', async () => {
    // Create complaint first
    const compRes = await request(app)
      .post('/api/complaints')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        categoryId: 'cat-pothole',
        description: 'Complaint for evidence testing',
        locationLat: 12.9716,
        locationLng: 77.5946,
      });

    const complaintId = compRes.body.data.complaint.id;

    const evRes = await request(app)
      .post('/api/evidence/init')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        complaintId,
        mimeType: 'image/jpeg',
        fileSize: 204800,
        clientSha256: 'a'.repeat(64),
        locationSource: 'live_gps',
        isLiveCaptured: true,
        gpsLat: 12.9716,
        gpsLng: 77.5946,
        gpsAccuracy: 4.5,
      });

    expect(evRes.status).toBe(201);
    expect(evRes.body.success).toBe(true);
    const ev = evRes.body.data.evidence;
    expect(ev.client_sha256).toBe('a'.repeat(64));
    expect(ev.server_sha256).toBeDefined();
    expect(ev.server_received_at).toBeDefined();
    expect(ev.location_source).toBe('live_gps');
  });

  it('keeps incomplete drafts out of official handoff and rejects fabricated filing/reference transitions', async () => {
    const created = await request(app).post('/api/complaints').set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').send({ categoryId: 'cat-pothole',
        description: 'Unprepared complaint test', locationLat: 13.34, locationLng: 77.1 });
    const id = created.body.data.complaint.id;
    const prepare = await request(app).post(`/api/complaints/${id}/prepare`).set('Cookie', authCookie).set('X-Requested-With', 'XMLHttpRequest');
    expect(prepare.status).toBe(409);
    expect(prepare.body.error.code).toBe('EVIDENCE_NOT_FINALIZED');
    const filed = await request(app).post(`/api/complaints/${id}/mark-filed`).set('Cookie', authCookie).set('X-Requested-With', 'XMLHttpRequest');
    expect(filed.status).toBe(409);
    const reference = await request(app).post(`/api/complaints/${id}/reference`).set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest').send({ reference: 'TEST-REF' });
    expect(reference.status).toBe(409);
    const saved = await prisma.complaint.findUnique({ where: { id }, include: { status_history: true } });
    expect(saved?.status).toBe('DRAFT');
    expect(saved?.official_reference).toBeNull();
    expect(saved?.status_history.map(item => item.status)).toEqual(['DRAFT']);
  });
});
