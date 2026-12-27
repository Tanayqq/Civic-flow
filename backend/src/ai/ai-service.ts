import OpenAI from 'openai';
import { env } from '../config/env';
import {
  AiModule,
  ClassificationResult,
  ClassificationResultSchema,
  DraftResult,
  DraftResultSchema,
  MunicipalCategory,
  SeverityLevel,
} from './types';
import {
  buildClassificationSystemPrompt,
  buildClassificationUserPrompt,
} from './prompts/classification.prompt';
import {
  buildDraftingSystemPrompt,
  buildDraftingUserPrompt,
} from './prompts/drafting.prompt';
import { buildVisionSystemPrompt } from './prompts/vision.prompt';

export interface DraftValidationResult {
  valid: boolean;
  violation?: string;
}

export function validateDraftContent(
  draft: DraftResult,
  rawDescription: string,
  location: string
): DraftValidationResult {
  const combinedDraftText = `${draft.summaryEn} ${draft.summaryKn} ${draft.summaryHi || ''} ${draft.actionRequired} ${draft.urgencyRationale}`;
  const inputLower = `${rawDescription} ${location}`.toLowerCase();

  // 1. Forbidden deadlines: number + hours/days, or "within N" (supports ASCII, Kannada, and Devanagari digits)
  const digitsPattern = '[0-9\\u0CE6-\\u0CEF\\u0966-\\u096F]+';
  const deadlineRegexEn = new RegExp(`\\b${digitsPattern}\\s*(?:hour|hr|day)s?\\b|\\bwithin\\s+${digitsPattern}`, 'i');
  const deadlineRegexReg = new RegExp(`${digitsPattern}\\s*(?:ಗಂಟೆ|ದಿನ|घंटे|घंटा|दिन)`, 'i');

  if (deadlineRegexEn.test(combinedDraftText) || deadlineRegexReg.test(combinedDraftText)) {
    return { valid: false, violation: 'Invented deadline with hours/days' };
  }

  // 2. Unstated road classifications
  const roadClasses = ['arterial', 'sub-arterial', 'highway', 'major corridor', 'expressway'];
  for (const rc of roadClasses) {
    if (new RegExp(`\\b${rc}\\b`, 'i').test(combinedDraftText) && !inputLower.includes(rc)) {
      return { valid: false, violation: `Unstated road classification: ${rc}` };
    }
  }

  // 3. First-person words and gendered Hindi forms
  if (/\b(?:I|my|me|we|our|us)\b/i.test(draft.summaryEn) || /\b(?:I|my|me|we|our|us)\b/i.test(draft.actionRequired)) {
    return { valid: false, violation: 'English first-person pronoun' };
  }
  if (/(?:ನಾನು|ನನ್ನ|ನಾವು|ನಮ್ಮ|ನಮಗೆ)/.test(draft.summaryKn)) {
    return { valid: false, violation: 'Kannada first-person pronoun' };
  }
  if (draft.summaryHi && /(?:मैं|मेरा|मेरी|मेरे|हम|हमारा|हमारी|हमारे|चाहता|चाहती)/.test(draft.summaryHi)) {
    return { valid: false, violation: 'Hindi first-person pronoun or gendered verb form' };
  }

  // 4. Invented telephone numbers or personal names not in input
  const phoneMatch = combinedDraftText.match(/\b(?:\+?\d{1,3}[- ]?)?\(?\d{2,5}\)?[- ]?\d{3,5}[- ]?\d{3,5}\b|\b\d{10}\b/);
  if (phoneMatch && !inputLower.includes(phoneMatch[0].trim())) {
    return { valid: false, violation: 'Invented telephone number not present in citizen input' };
  }

  // 5. A draft is shown before anything is filed, so it must not claim a complaint was submitted.
  // Skipped when the citizen mentions an earlier complaint, which the draft may repeat.
  const filedClaim = [
    /\b(?:complaint|grievance)s?\b[^.]*\b(?:is|are|was|were|been|being|hereby)\s+(?:\w+\s+)?(?:submitted|filed|lodged|registered)\b/i,
    /ದೂರ(?:ು|ನ್ನು|ಿ)[^.]*(?:ಸಲ್ಲಿಸ|ದಾಖಲಿಸ|ದಾಖಲಾ|ನೋಂದಾಯಿಸ)/,
    /शिकायत[^।.]*(?:दर्ज|प्रस्तुत|जमा|पंजीकृत)/,
  ];
  const mentionsComplaint = /complain|grievance|\b(?:filed|lodged|submitted|reported)\b|ದೂರ(?:ು|ನ್ನು|ಿ)|शिकायत/i.test(rawDescription);
  if (!mentionsComplaint && filedClaim.some((claim) => claim.test(combinedDraftText))) {
    return { valid: false, violation: 'Claims the complaint was already filed' };
  }

  return { valid: true };
}

export class ProviderAgnosticAiService implements AiModule {
  private client: OpenAI | null = null;
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly fastModel: string;
  private readonly draftModel: string;
  private readonly visionModel: string;

  constructor() {
    this.baseUrl = env.AI_BASE_URL;
    this.apiKey = env.AI_API_KEY;
    this.fastModel = env.MODEL_FAST;
    this.draftModel = env.MODEL_DRAFT;
    this.visionModel = env.MODEL_VISION;

    if (this.apiKey && this.apiKey.trim() !== '') {
      this.client = new OpenAI({
        baseURL: this.baseUrl,
        apiKey: this.apiKey,
      });
    }
  }

  public getModelsConfig() {
    return {
      baseUrl: this.baseUrl,
      fastModel: this.fastModel,
      draftModel: this.draftModel,
      visionModel: this.visionModel,
      hasApiKey: Boolean(this.apiKey && this.apiKey.trim() !== ''),
    };
  }

  /**
   * Sanitizes model output by stripping reasoning blocks (<think>...</think>)
   * and extracting JSON from markdown code fences.
   */
  public cleanModelOutput(rawText: string): any {
    // 1. Strip reasoning / thinking tags (e.g. <think>...</think>)
    let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    // 2. Extract JSON from markdown fences if present
    const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }

    // 3. Fallback: extract substring between first '{' and last '}'
    const startIdx = cleaned.indexOf('{');
    const endIdx = cleaned.lastIndexOf('}');
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      cleaned = cleaned.substring(startIdx, endIdx + 1);
    }

    return JSON.parse(cleaned);
  }

  public async listModels(): Promise<string[]> {
    if (!this.client) {
      return ['[MOCK_FALLBACK] No AI_API_KEY configured'];
    }
    try {
      const list = await this.client.models.list();
      return list.data.map((m) => m.id);
    } catch (err: any) {
      console.warn(`[AI Layer] Error listing models from ${this.baseUrl}:`, err.message);
      return [];
    }
  }

  async classifyIssue(
    text: string,
    metadata?: { location?: string; hasPhoto?: boolean; photoBase64?: string }
  ): Promise<ClassificationResult> {
    const isVision = Boolean(metadata?.photoBase64);

    if (!this.client) {
      return isVision ? this.fallbackVisionClassify(text) : this.fallbackClassify(text);
    }

    const systemPrompt = isVision && this.visionModel
      ? buildVisionSystemPrompt()
      : buildClassificationSystemPrompt();

    const userPrompt = buildClassificationUserPrompt(text, metadata?.location, metadata?.hasPhoto);
    const userMessageContent = metadata?.photoBase64
      ? [
          {
            type: 'text' as const,
            text: userPrompt,
          },
          {
            type: 'image_url' as const,
            image_url: {
              url: metadata.photoBase64.startsWith('data:')
                ? metadata.photoBase64
                : `data:image/jpeg;base64,${metadata.photoBase64}`,
            },
          },
        ]
      : userPrompt;

    // Attempt with 1 retry on invalid output
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          model: isVision ? this.visionModel : this.fastModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessageContent as any },
          ],
          temperature: 0.1,
          max_tokens: 1000, // Raised to 1000 for reasoning models headroom
          response_format: { type: 'json_object' },
        });

        const rawContent = response.choices?.[0]?.message?.content || '{}';
        const parsedJson = this.cleanModelOutput(rawContent);
        return ClassificationResultSchema.parse({
          ...parsedJson,
          source: 'model',
        });
      } catch (err: any) {
        console.warn(`[AI Layer] Classification attempt ${attempt} failed: ${err.message}`);
        if (attempt === 2) {
          return isVision ? this.fallbackVisionClassify(text) : this.fallbackClassify(text);
        }
      }
    }

    return isVision ? this.fallbackVisionClassify(text) : this.fallbackClassify(text);
  }

  async draftComplaint(
    category: string,
    rawDescription: string,
    location: string,
    severity: string
  ): Promise<DraftResult> {
    if (!this.client) {
      return this.fallbackDraft(category, rawDescription, location, severity);
    }

    const systemPrompt = buildDraftingSystemPrompt();
    const userPrompt = buildDraftingUserPrompt(category, rawDescription, location, severity);

    // Attempt with 1 retry on invalid output or runtime guard violation
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          model: this.draftModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: 2000, // Raised to 2000 for bilingual draft + reasoning headroom
          response_format: { type: 'json_object' },
        });

        const rawContent = response.choices?.[0]?.message?.content || '{}';
        const parsedJson = this.cleanModelOutput(rawContent);
        const draft = DraftResultSchema.parse({
          ...parsedJson,
          source: 'model',
        });

        // Runtime guard: validate output for forbidden patterns
        const guardResult = validateDraftContent(draft, rawDescription, location);
        if (!guardResult.valid) {
          console.warn(`[AI Layer] Draft runtime guard violation on attempt ${attempt}: ${guardResult.violation}`);
          if (attempt === 2) {
            return this.fallbackDraft(category, rawDescription, location, severity);
          }
          continue; // retry once
        }

        return draft;
      } catch (err: any) {
        console.warn(`[AI Layer] Drafting attempt ${attempt} failed: ${err.message}`);
        if (attempt === 2) {
          return this.fallbackDraft(category, rawDescription, location, severity);
        }
      }
    }

    return this.fallbackDraft(category, rawDescription, location, severity);
  }

  public fallbackVisionClassify(_text?: string): ClassificationResult {
    return {
      category: null,
      confidence: 0,
      severity: 'MEDIUM',
      explanation: 'Vision processing failed or unavailable. Please choose an issue category manually.',
      detectedEntities: [],
      source: 'fallback',
    };
  }

  public fallbackClassify(text: string): ClassificationResult {
    const lower = text.toLowerCase();
    let res: { category: MunicipalCategory; confidence: number; severity: SeverityLevel; explanation: string; detectedEntities: string[] };
    if (lower.includes('manhole') || lower.includes('chamber')) {
      res = {
        category: 'open_manhole',
        confidence: 0.98,
        severity: 'CRITICAL',
        explanation: 'Open or broken chamber lid posing immediate physical danger to pedestrians and traffic.',
        detectedEntities: ['open_manhole', 'broken_lid'],
      };
    } else if (lower.includes('light') || lower.includes('dark') || lower.includes('electric') || lower.includes('lamp') || lower.includes('wire')) {
      res = {
        category: 'streetlight_fault',
        confidence: 0.89,
        severity: 'MEDIUM',
        explanation: 'Non-functional street luminaire or electrical hazard.',
        detectedEntities: ['streetlight', 'pole_outage'],
      };
    } else if (lower.includes('water') || lower.includes('sewage') || lower.includes('drain') || lower.includes('pipe')) {
      res = {
        category: 'water_leakage_sewage',
        confidence: 0.91,
        severity: 'HIGH',
        explanation: 'Detected pipeline leak or overflowing sewer line managed by BWSSB.',
        detectedEntities: ['pipe_leakage', 'sewage_overflow'],
      };
    } else if (lower.includes('pothole') || lower.includes('crater') || lower.includes('asphalt') || lower.includes('road damage')) {
      res = {
        category: 'pothole_road_damage',
        confidence: 0.94,
        severity: 'HIGH',
        explanation: 'Detected asphalt roadway crater posing hazardous conditions for two-wheelers and vehicular traffic.',
        detectedEntities: ['pothole', 'asphalt_damage', 'roadway'],
      };
    } else {
      res = {
        category: 'garbage_dumping',
        confidence: 0.88,
        severity: 'MEDIUM',
        explanation: 'Accumulated solid municipal waste or uncollected garbage.',
        detectedEntities: ['solid_waste', 'uncollected_garbage'],
      };
    }
    return {
      ...res,
      source: 'fallback',
    };
  }

  public fallbackDraft(category: string, rawDescription: string, location: string, severity: string): DraftResult {
    const categoryTitle = category.replace(/_/g, ' ');
    return {
      summaryEn: `Issue reported: ${categoryTitle} at ${location}. Reported details: ${rawDescription}`,
      summaryKn: `${location} ಬಳಿ ${categoryTitle} ಸಮಸ್ಯೆ. ವಿವರ: ${rawDescription}`,
      summaryHi: `${location} के पास ${categoryTitle} की समस्या। विवरण: ${rawDescription}`,
      actionRequired: 'Inspect the location and address the reported issue.',
      urgencyRationale: `AI-suggested severity rating: ${severity} based on reported civic concern.`,
      source: 'fallback',
    };
  }
}
