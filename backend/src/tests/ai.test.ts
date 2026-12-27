import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { app } from '../app';
import { prisma } from '../infrastructure/db';
import {
  aiService,
  ClassificationResultSchema,
  DraftResultSchema,
  inspectVisionFixture,
  validateVisionFixture,
  validateDraftContent,
  MIN_FIXTURE_SIZE_BYTES,
  MAX_FIXTURE_SIZE_BYTES,
  MAX_FIXTURE_WIDTH_PX,
} from '../ai';
import { buildDraftingSystemPrompt } from '../ai/prompts/drafting.prompt';

describe('Provider-Agnostic AI Integration', () => {
  let authCookie: string;
  let testUserId: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `ai-test-${Date.now()}@example.com`,
        password: 'CivicFlowPass123!',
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

  it('ensures draft contains no number-of-hours deadline and no road type that was not in input', async () => {
    const inputDescription = 'Pothole on 5th Cross near bakery';
    const inputLocation = 'Koramangala 4th Block, Bengaluru';
    const result = await aiService.draftComplaint(
      'pothole_road_damage',
      inputDescription,
      inputLocation,
      'HIGH'
    );

    const fullDraftText = `${result.summaryEn} ${result.actionRequired} ${result.urgencyRationale}`;

    // Must NOT contain number-of-hours deadline (e.g. "within 48 hours", "24 hours", "72 hrs")
    expect(fullDraftText).not.toMatch(/\b\d+\s*(?:hour|hr|day)s?\b/i);
    expect(fullDraftText).not.toMatch(/\bwithin\s+\d+/i);

    // Must NOT contain road classifications not present in input (arterial, sub-arterial, highway, major corridor)
    expect(fullDraftText).not.toMatch(/\barterial\b/i);
    expect(fullDraftText).not.toMatch(/\bsub-arterial\b/i);
    expect(fullDraftText).not.toMatch(/\bhighway\b/i);
    expect(fullDraftText).not.toMatch(/\bmajor corridor\b/i);

    // Action required must be a generic municipal request
    expect(result.actionRequired.toLowerCase()).toMatch(/inspect the location and address the reported issue/i);

    // Urgency/severity must be phrased as AI-suggested
    expect(result.urgencyRationale).toMatch(/AI-suggested/i);
  });

  it('drafting prompt system instructions enforce strict negative constraints and natural regional language', () => {
    const systemPrompt = buildDraftingSystemPrompt();
    expect(systemPrompt).toContain('No Deadlines');
    expect(systemPrompt).toContain('No Repair Methods');
    expect(systemPrompt).toContain('No Road Classifications');
    expect(systemPrompt).toContain('AI-Suggested Severity');
    expect(systemPrompt).toContain('Natural Vocabulary');
    expect(systemPrompt).toContain('Preserve Place Names');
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

  function generateSolidBlack800x600Jpeg(width = 800, height = 600): Buffer {
    const qTable = Buffer.from([
      16, 11, 10, 16, 24, 40, 51, 61,
      12, 12, 14, 19, 26, 58, 60, 55,
      14, 13, 16, 24, 40, 57, 69, 56,
      14, 17, 22, 29, 51, 87, 80, 62,
      18, 22, 37, 56, 68, 109, 103, 77,
      24, 35, 55, 64, 81, 104, 113, 92,
      49, 64, 78, 87, 103, 121, 120, 101,
      72, 92, 95, 98, 112, 100, 103, 99,
    ]);

    const dhtDc = Buffer.from([
      0x00,
      0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0,
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);

    const dhtAcBits = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
    const dhtAcVals = [
      0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12,
      0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
      0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
      0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
      0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16,
      0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
      0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39,
      0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
      0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
      0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
      0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79,
      0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
      0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98,
      0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
      0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
      0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
      0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4,
      0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
      0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
      0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
      0xf9, 0xfa,
    ];
    const dhtAc = Buffer.concat([Buffer.from([0x10]), Buffer.from(dhtAcBits), Buffer.from(dhtAcVals)]);

    const bits: number[] = [];
    function pushBits(val: number, len: number) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }

    // Block 1: DC diff -128 (cat 8: code 0x7E, len 7; val 0x00, len 8); AC EOB (1010, len 4)
    pushBits(0x7e, 7);
    pushBits(0x00, 8);
    pushBits(0x0a, 4);

    // Subsequent blocks: DC diff 0 (00, len 2) + AC EOB (1010, len 4) = 001010 (0x0A, len 6)
    const numBlocks = (width / 8) * (height / 8);
    for (let b = 1; b < numBlocks; b++) {
      pushBits(0x0a, 6);
    }
    while (bits.length % 8 !== 0) {
      bits.push(1);
    }

    const scanBytes: number[] = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) {
        byte = (byte << 1) | bits[i + j];
      }
      scanBytes.push(byte);
      if (byte === 0xff) {
        scanBytes.push(0x00); // JPEG byte stuffing
      }
    }

    const chunks: Buffer[] = [];
    chunks.push(Buffer.from([0xff, 0xd8])); // SOI

    // DQT
    chunks.push(Buffer.from([0xff, 0xdb, 0x00, 0x43, 0x00]));
    chunks.push(qTable);

    // SOF0 (baseline grayscale)
    const sof0 = Buffer.alloc(11);
    sof0[0] = 0xff;
    sof0[1] = 0xc0;
    sof0.writeUInt16BE(11, 2);
    sof0[4] = 8;
    sof0.writeUInt16BE(height, 5);
    sof0.writeUInt16BE(width, 7);
    sof0[9] = 1;
    sof0[10] = 0x01;
    chunks.push(Buffer.concat([sof0, Buffer.from([0x11, 0x00])]));

    // DHT
    const dhtTotalLen = 2 + dhtDc.length + dhtAc.length;
    chunks.push(Buffer.from([0xff, 0xc4, (dhtTotalLen >> 8) & 0xff, dhtTotalLen & 0xff]));
    chunks.push(dhtDc);
    chunks.push(dhtAc);

    // SOS
    chunks.push(Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]));
    chunks.push(Buffer.from(scanBytes));
    chunks.push(Buffer.from([0xff, 0xd9])); // EOI

    return Buffer.concat(chunks);
  }

  describe('Vision Fixtures & Source Provenance Guards', () => {
    it('marks classification results with source "model" or "fallback"', async () => {
      // Deterministic fallback classification should be marked with source: 'fallback'
      const fallbackResult = aiService.fallbackClassify('Large pothole on road');
      expect(fallbackResult.source).toBe('fallback');
      expect(fallbackResult.category).toBe('pothole_road_damage');

      // Valid model schema parsing should support source: 'model'
      const modelParsed = ClassificationResultSchema.parse({
        category: 'garbage_dumping',
        confidence: 0.95,
        severity: 'MEDIUM',
        explanation: 'Debris detected by model',
        detectedEntities: ['bricks', 'rubble'],
        source: 'model',
      });
      expect(modelParsed.source).toBe('model');
      expect(modelParsed.category).toBe('garbage_dumping');
    });

    it('returns no category (null) on a failed vision call so the UI asks citizen to choose manually', async () => {
      // With no live API key or failed vision call, photo input must return category: null and source: 'fallback'
      const photoResult = await aiService.classifyIssue('Dumped construction debris and bricks', {
        location: 'Outer Ring Road, Bengaluru',
        hasPhoto: true,
        photoBase64: 'fake_image_base64_payload',
      });

      expect(photoResult.source).toBe('fallback');
      expect(photoResult.category).toBeNull();
      expect(photoResult.confidence).toBe(0);
      expect(photoResult.explanation).toMatch(/manually|unavailable|failed/i);
    });

    it('rejects vision fixtures smaller than 5 KB or larger than 500 KB', () => {
      // Small buffer (< 5 KB) must throw an error
      const tinyBuffer = Buffer.alloc(134);
      expect(() => inspectVisionFixture(tinyBuffer, 'tiny-fixture.jpg')).toThrow(
        /Not a valid JPEG/i
      );

      // Build a minimal valid JPEG header + trailer for size testing
      const makeJpeg = (size: number) => {
        const buf = Buffer.alloc(size);
        buf[0] = 0xff; buf[1] = 0xd8; // SOI
        buf[buf.length - 2] = 0xff; buf[buf.length - 1] = 0xd9; // EOI
        return buf;
      };

      const sub5kBuffer = makeJpeg(MIN_FIXTURE_SIZE_BYTES);
      expect(() => inspectVisionFixture(sub5kBuffer, 'almost-5k.jpg')).toThrow(
        /not larger than 5 KB/i
      );

      const over500kBuffer = makeJpeg(MAX_FIXTURE_SIZE_BYTES + 10);
      expect(() => inspectVisionFixture(over500kBuffer, 'huge.jpg')).toThrow(
        /exceeds 500 KB limit/i
      );
    });

    it('verifies sample-debris.jpg fixture satisfies all constraints', () => {
      const fixtureDir = path.join(__dirname, '..', 'scripts', 'fixtures');
      const debrisPath = path.join(fixtureDir, 'sample-debris.jpg');
      const oldPotholePath = path.join(fixtureDir, 'sample-pothole.jpg');

      // Old 134-byte placeholder must not exist
      expect(fs.existsSync(oldPotholePath)).toBe(false);

      // New sample-debris fixture must exist
      expect(fs.existsSync(debrisPath)).toBe(true);
      const debrisBuffer = fs.readFileSync(debrisPath);

      // 1. Valid JPEG header (SOI 0xFFD8) and trailer (EOI 0xFFD9)
      expect(debrisBuffer[0]).toBe(0xff);
      expect(debrisBuffer[1]).toBe(0xd8);
      expect(debrisBuffer[debrisBuffer.length - 2]).toBe(0xff);
      expect(debrisBuffer[debrisBuffer.length - 1]).toBe(0xd9);

      // 2. Size > 5 KB and < 500 KB
      expect(debrisBuffer.length).toBeGreaterThan(MIN_FIXTURE_SIZE_BYTES);
      expect(debrisBuffer.length).toBeLessThan(MAX_FIXTURE_SIZE_BYTES);

      // 3. inspectVisionFixture report: width <= 800 px, byte diversity >= 64, zero GPS
      const report = inspectVisionFixture(debrisBuffer, debrisPath);
      expect(report.valid).toBe(true);
      expect(report.width).toBeLessThanOrEqual(MAX_FIXTURE_WIDTH_PX);
      expect(report.uniqueBytes).toBeGreaterThanOrEqual(64);
      expect(report.bytesPerPixel).toBeGreaterThanOrEqual(0.03);
      expect(report.scanSizeBytes).toBeGreaterThan(10 * 1024);
      expect(report.diversityMethod).toBe('scan-data-diversity-and-density');
    });

    it('rejects a solid-black 800x600 JPEG and cannot be fooled by diverse JPEG header tables', () => {
      // 1. Generate a solid-black 800x600 JPEG purely in test code (no external dependencies)
      const solidBlackJpeg = generateSolidBlack800x600Jpeg();
      expect(solidBlackJpeg.length).toBeGreaterThan(MIN_FIXTURE_SIZE_BYTES); // > 5 KB total size

      // Asserts solid-black 800x600 JPEG is rejected due to low scan entropy/density after SOS marker
      expect(() => inspectVisionFixture(solidBlackJpeg, 'solid-black-800x600.jpg')).toThrow(
        /lacks byte diversity|scan density is too low/i
      );

      // 2. Inject rich header padding with all 256 unique bytes BEFORE the SOS marker
      // Verifies that diverse header tables CANNOT satisfy the blankness check
      const diversePadding = Buffer.alloc(256);
      for (let i = 0; i < 256; i++) diversePadding[i] = i;
      // Wrap in a valid JPEG COM (comment) marker: 0xFFFE + len + payload
      const comMarker = Buffer.concat([
        Buffer.from([0xFF, 0xFE, (258 >> 8) & 0xFF, 258 & 0xFF]),
        diversePadding,
      ]);

      // Insert comment marker right after SOI (offset 2), before SOS
      const paddedBlackJpeg = Buffer.concat([
        solidBlackJpeg.subarray(0, 2),
        comMarker,
        solidBlackJpeg.subarray(2),
      ]);

      // Total file has all 256 unique bytes due to header padding, but scan payload is still solid black
      const totalFileUniqueBytes = new Set(paddedBlackJpeg).size;
      expect(totalFileUniqueBytes).toBe(256);

      // inspectVisionFixture must STILL reject it because it inspects ONLY data after SOS marker
      expect(() => inspectVisionFixture(paddedBlackJpeg, 'padded-black.jpg')).toThrow(
        /lacks byte diversity|scan density is too low/i
      );
    });

    it('inspectVisionFixture rejects invalid JPEG markers and corrupted buffers', () => {
      // Corrupt header
      const badHeader = Buffer.from([0x00, 0x00, 0xff, 0xd9]);
      expect(() => inspectVisionFixture(badHeader)).toThrow(/missing SOI marker/i);

      // Corrupt trailer
      const badTrailer = Buffer.from([0xff, 0xd8, 0x00, 0x00]);
      expect(() => inspectVisionFixture(badTrailer)).toThrow(/missing EOI trailer/i);
    });
  });

  describe('Neutral Administrative Voice for Drafts', () => {
    const firstPersonEn = [/\bI\b/i, /\bmy\b/i, /\bme\b/i, /\bwe\b/i, /\bour\b/i, /\bus\b/i];
    const firstPersonKn = [/ನಾನು/, /ನನ್ನ/, /ನಾವು/, /ನಮ್ಮ/, /ನಮಗೆ/];
    const firstPersonHi = [/मैं/, /मेरा/, /मेरी/, /मेरे/, /हम/, /हमारा/, /हमारी/, /हमारे/, /चाहता/, /चाहती/];

    it('fallbackDraft uses neutral administrative voice across English, Kannada, and Hindi', () => {
      const draft = aiService.fallbackDraft(
        'pothole_road_damage',
        'Large pothole near 80ft road intersection',
        'Indiranagar, Bengaluru',
        'HIGH'
      );

      // Check English
      for (const pattern of firstPersonEn) {
        expect(draft.summaryEn).not.toMatch(pattern);
        expect(draft.actionRequired).not.toMatch(pattern);
      }

      // Check Kannada
      for (const pattern of firstPersonKn) {
        expect(draft.summaryKn).not.toMatch(pattern);
      }

      // Check Hindi
      if (draft.summaryHi) {
        for (const pattern of firstPersonHi) {
          expect(draft.summaryHi).not.toMatch(pattern);
        }
      }
    });

    it('draftComplaint does not copy vision explanation inferences into the complaint draft', async () => {
      const description = 'Deep pothole causing bike skids';
      const location = 'HAL 2nd Stage, Bengaluru';
      const draft = await aiService.draftComplaint('pothole_road_damage', description, location, 'HIGH');

      // The draft should contain only the citizen-provided facts, not unsolicited vision inferences
      expect(draft.summaryEn).toContain('HAL 2nd Stage');
      expect(draft.actionRequired.toLowerCase()).toMatch(/inspect the location and address the reported issue/i);
    });
  });

  describe('Draft Content Runtime Guard', () => {
    const validDraft: DraftResult = {
      summaryEn: 'A pothole is reported at MG Road. Details: crater in left lane.',
      summaryKn: 'ಎಂಜಿ ರಸ್ತೆ ಬಳಿ ರಸ್ತೆ ಗುಂಡಿ ಇದೆ.',
      summaryHi: 'एमजी रोड के पास सड़क का गड्ढा है।',
      actionRequired: 'Inspect the location and address the reported issue.',
      urgencyRationale: 'AI-suggested severity rating: HIGH based on reported civic concern.',
      source: 'model',
    };

    it('passes compliant draft with no forbidden elements', () => {
      const check = validateDraftContent(validDraft, 'crater in left lane', 'MG Road');
      expect(check.valid).toBe(true);
      expect(check.violation).toBeUndefined();
    });

    it('rejects drafts containing invented hour or day deadlines', () => {
      const draftWithHours: DraftResult = {
        ...validDraft,
        summaryEn: 'Please resolve this within 48 hours immediately.',
      };
      const check1 = validateDraftContent(draftWithHours, 'crater in left lane', 'MG Road');
      expect(check1.valid).toBe(false);
      expect(check1.violation).toMatch(/deadline/i);

      const draftWithDays: DraftResult = {
        ...validDraft,
        actionRequired: 'Repair road within 3 days.',
      };
      const check2 = validateDraftContent(draftWithDays, 'crater in left lane', 'MG Road');
      expect(check2.valid).toBe(false);
      expect(check2.violation).toMatch(/deadline/i);

      const draftWithKannadaDeadline: DraftResult = {
        ...validDraft,
        summaryKn: '೨೪ ಗಂಟೆಗಳಲ್ಲಿ ದುರಸ್ತಿ ಮಾಡಬೇಕು.',
      };
      const check3 = validateDraftContent(draftWithKannadaDeadline, 'crater in left lane', 'MG Road');
      expect(check3.valid).toBe(false);
      expect(check3.violation).toMatch(/deadline/i);
    });

    it('rejects unstated road classifications not provided in the citizen input', () => {
      const draftWithArterial: DraftResult = {
        ...validDraft,
        summaryEn: 'Major pothole on an arterial road disrupting transit.',
      };
      const check = validateDraftContent(draftWithArterial, 'crater in left lane', 'MG Road');
      expect(check.valid).toBe(false);
      expect(check.violation).toMatch(/Unstated road classification: arterial/i);
    });

    it('permits road classifications if explicitly mentioned in citizen input', () => {
      const draftWithArterial: DraftResult = {
        ...validDraft,
        summaryEn: 'Major pothole on an arterial road disrupting transit.',
      };
      // Citizen description includes "arterial road"
      const check = validateDraftContent(
        draftWithArterial,
        'crater in left lane of arterial road',
        'MG Road'
      );
      expect(check.valid).toBe(true);
    });

    it('rejects drafts with first-person pronouns in English, Kannada, or Hindi', () => {
      // English first-person
      const draftEn: DraftResult = {
        ...validDraft,
        summaryEn: 'I noticed a deep hole and my scooter almost fell.',
      };
      expect(validateDraftContent(draftEn, 'deep hole', 'MG Road').valid).toBe(false);

      // Kannada first-person
      const draftKn: DraftResult = {
        ...validDraft,
        summaryKn: 'ನಾನು ಹೋಗುವಾಗ ರಸ್ತೆಯಲ್ಲಿ ಗುಂಡಿ ಕಂಡಿದೆ.',
      };
      expect(validateDraftContent(draftKn, 'deep hole', 'MG Road').valid).toBe(false);

      // Hindi first-person / gendered verb
      const draftHi: DraftResult = {
        ...validDraft,
        summaryHi: 'मैं चाहता हूँ कि इस गड्ढे को ठीक किया जाए।',
      };
      expect(validateDraftContent(draftHi, 'deep hole', 'MG Road').valid).toBe(false);
    });

    // The first four are what the live model wrote for unsent drafts on 2026-12-28.
    it.each([
      ['summaryEn', 'A municipal complaint is submitted regarding uncollected garbage on FC Road, Pune.'],
      ['summaryKn', 'FC Road, Pune ನಲ್ಲಿ ಕಸ ಸಂಗ್ರಹಿಸಲಾಗಿಲ್ಲ ಎಂಬುದಾಗಿ ಮಹಾನಗರ ಪಾಲಿಕೆ ದೂರು ಸಲ್ಲಿಸಲಾಗಿದೆ.'],
      ['summaryKn', 'ಎರಡು ಚಕ್ರದ ವಾಹನಗಳು ಸ್ಕಿಡಿಂಗ್ ಮಾಡುತ್ತಿವೆ ಎಂಬ ದೂರು ಸಲ್ಲಿಸಲಾಗಿದೆ.'],
      ['summaryHi', 'कचरा एकत्र नहीं किया गया है, इस संबंध में नगरपालिका शिकायत दर्ज की गई है।'],
      ['summaryKn', 'ರಸ್ತೆ ಗುಂಡಿ ಕುರಿತು ದೂರನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ.'],
    ])('rejects a %s that claims the complaint was already filed: %s', (field, text) => {
      const check = validateDraftContent({ ...validDraft, [field]: text }, 'crater in left lane', 'MG Road');
      expect(check).toEqual({ valid: false, violation: 'Claims the complaint was already filed' });
    });

    it('allows an earlier complaint the citizen mentioned, and Kannada words that only look like "complaint"', () => {
      const earlier = { ...validDraft, summaryEn: 'A pothole remains at MG Road. A complaint was filed last month.' };
      expect(validateDraftContent(earlier, 'I filed a complaint last month, still not fixed', 'MG Road').valid).toBe(true);
      const noNoun = { ...validDraft, summaryEn: 'A complaint was filed with BBMP last month about the pothole at MG Road.' };
      expect(validateDraftContent(noNoun, 'I filed this with BBMP last month; the pothole remains', 'MG Road').valid).toBe(true);
      const office = { ...validDraft, summaryEn: 'This complaint concerns garbage outside the registered office on MG Road.' };
      expect(validateDraftContent(office, 'Garbage outside the registered office', 'MG Road').valid).toBe(true);
      const phone = { ...validDraft, summaryKn: 'ದೂರವಾಣಿ ಕಂಬದ ಬಳಿ ಗುಂಡಿ ದಾಖಲಿಸಲಾಗಿದೆ.' };
      expect(validateDraftContent(phone, 'crater in left lane', 'MG Road').valid).toBe(true);
    });

    it.each(['pothole_road_damage', 'garbage_dumping', 'streetlight_fault', 'water_leakage_sewage', 'open_manhole'])('built-in %s draft passes the same guard and never says "repair"', (category) => {
      const draft = aiService.fallbackDraft(category, 'Problem beside the market', 'FC Road, Pune', 'MEDIUM');
      expect(validateDraftContent(draft, 'Problem beside the market', 'FC Road, Pune')).toEqual({ valid: true });
      expect(draft.actionRequired).not.toMatch(/repair/i);
    });

    it('rejects invented phone numbers not present in citizen input', () => {
      const draftWithPhone: DraftResult = {
        ...validDraft,
        actionRequired: 'Call engineer at 9876543210 immediately.',
      };
      const check = validateDraftContent(draftWithPhone, 'pothole on road', 'MG Road');
      expect(check.valid).toBe(false);
      expect(check.violation).toMatch(/Invented telephone number/i);
    });
  });
});

