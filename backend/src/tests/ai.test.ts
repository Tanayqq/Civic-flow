import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import { aiService, ClassificationResultSchema, DraftResultSchema } from '../ai';

describe('Provider-Agnostic AI Integration', () => {
  let authCookie: string;
  let testUserId: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `ai-test-${Date.now()}@example.com`,
        password: 'Password123!',
        name: 'AI Tester',
        consentGiven: true,
      });

    testUserId = res.body.data?.user?.id;
    const cookies = res.headers['set-cookie'];
    if (cookies) {
      authCookie = cookies.find((c: string) => c.includes('token=')).split(';')[0];
    }
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    }
  });

  it('classifies citizen complaint text and outputs valid schema with severity', async () => {
    const text = 'Large deep pothole on MG Road near Brigade junction causing two-wheeler accidents.';
    const result = await aiService.classifyIssue(text, { location: 'MG Road, Bengaluru' });

    // Validate with Zod
    const validated = ClassificationResultSchema.safeParse(result);
    expect(validated.success).toBe(true);

    expect(result.category).toBe('pothole_road_damage');
    expect(result.confidence).toBeGreaterThan(0.5);
    expect(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).toContain(result.severity);
    expect(result.explanation.length).toBeGreaterThan(10);
  });

  it('synthesizes formal bilingual complaint drafts in English and Kannada', async () => {
    const result = await aiService.draftComplaint(
      'pothole_road_damage',
      'Large crater in right lane near Trinity Metro station',
      'MG Road, Shantalanagar, Ward 111',
      'HIGH'
    );

    const validated = DraftResultSchema.safeParse(result);
    expect(validated.success).toBe(true);
    expect(result.summaryEn).toContain('MG Road');
    expect(result.summaryKn.length).toBeGreaterThan(5);
    expect(result.actionRequired.length).toBeGreaterThan(5);
  });

  it('provides POST /api/complaints/analyze endpoint for intake flow', async () => {
    const res = await request(app)
      .post('/api/complaints/analyze')
      .set('Cookie', authCookie)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({
        text: 'Broken streetlight on 12th Main Road, dark street at night posing safety hazard.',
        location: 'Indiranagar, Bengaluru',
        hasPhoto: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.classification.category).toBe('streetlight_fault');
    expect(res.body.data.draft.summaryEn).toBeDefined();
    expect(res.body.data.modelUsed).toContain(aiService.getModelsConfig().fastModel);
  });

  it('strips <think> reasoning tags and markdown fences from model output', () => {
    const rawWithReasoning = `
      <think>
      The user is reporting an open manhole on 100ft road.
      Category should be open_manhole, severity CRITICAL.
      </think>
      \`\`\`json
      {
        "category": "open_manhole",
        "confidence": 0.99,
        "severity": "CRITICAL",
        "detectedEntities": ["open manhole"],
        "explanation": "Open drain chamber dangerous to pedestrians"
      }
      \`\`\`
    `;

    const cleaned = aiService.cleanModelOutput(rawWithReasoning);
    expect(cleaned.category).toBe('open_manhole');
    expect(cleaned.severity).toBe('CRITICAL');
    expect(cleaned.confidence).toBe(0.99);
  });

  it('provides GET /api/complaints/duplicates for nearby deduplication', async () => {
    const res = await request(app)
      .get('/api/complaints/duplicates?lat=12.9716&lng=77.5946&issueType=pothole_road_damage')
      .set('Cookie', authCookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.duplicates)).toBe(true);
  });
});
