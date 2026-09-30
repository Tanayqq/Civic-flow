import OpenAI from 'openai';
import { env } from '../config/env';
import {
  AiModule,
  ClassificationResult,
  ClassificationResultSchema,
  DraftResult,
  DraftResultSchema,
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
    if (!this.client) {
      return this.fallbackClassify(text);
    }

    const systemPrompt = metadata?.photoBase64 && this.visionModel
      ? buildVisionSystemPrompt()
      : buildClassificationSystemPrompt();

    const userPrompt = buildClassificationUserPrompt(text, metadata?.location, metadata?.hasPhoto);

    // Attempt with 1 retry on invalid output
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          model: metadata?.photoBase64 ? this.visionModel : this.fastModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.1,
          max_tokens: 500, // Capped per requirement 4
          response_format: { type: 'json_object' },
        });

        const rawContent = response.choices?.[0]?.message?.content || '{}';
        const parsedJson = this.cleanModelOutput(rawContent);
        return ClassificationResultSchema.parse(parsedJson);
      } catch (err: any) {
        console.warn(`[AI Layer] Classification attempt ${attempt} failed: ${err.message}`);
        if (attempt === 2) {
          return this.fallbackClassify(text);
        }
      }
    }

    return this.fallbackClassify(text);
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

    // Attempt with 1 retry on invalid output
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          model: this.draftModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.2,
          max_tokens: 1500, // Capped per requirement 4
          response_format: { type: 'json_object' },
        });

        const rawContent = response.choices?.[0]?.message?.content || '{}';
        const parsedJson = this.cleanModelOutput(rawContent);
        return DraftResultSchema.parse(parsedJson);
      } catch (err: any) {
        console.warn(`[AI Layer] Drafting attempt ${attempt} failed: ${err.message}`);
        if (attempt === 2) {
          return this.fallbackDraft(category, rawDescription, location, severity);
        }
      }
    }

    return this.fallbackDraft(category, rawDescription, location, severity);
  }

  public fallbackClassify(text: string): ClassificationResult {
    const lower = text.toLowerCase();
    if (lower.includes('manhole') || lower.includes('chamber')) {
      return {
        category: 'open_manhole',
        confidence: 0.98,
        severity: 'CRITICAL',
        explanation: 'Open or broken chamber lid posing immediate physical danger to pedestrians and traffic.',
        detectedEntities: ['open_manhole', 'broken_lid'],
      };
    }
    if (lower.includes('light') || lower.includes('dark') || lower.includes('electric') || lower.includes('lamp') || lower.includes('wire')) {
      return {
        category: 'streetlight_fault',
        confidence: 0.89,
        severity: 'MEDIUM',
        explanation: 'Non-functional street luminaire or electrical hazard.',
        detectedEntities: ['streetlight', 'pole_outage'],
      };
    }
    if (lower.includes('water') || lower.includes('sewage') || lower.includes('drain') || lower.includes('pipe')) {
      return {
        category: 'water_leakage_sewage',
        confidence: 0.91,
        severity: 'HIGH',
        explanation: 'Detected pipeline leak or overflowing sewer line managed by BWSSB.',
        detectedEntities: ['pipe_leakage', 'sewage_overflow'],
      };
    }
    if (lower.includes('pothole') || lower.includes('crater') || lower.includes('asphalt') || lower.includes('road damage')) {
      return {
        category: 'pothole_road_damage',
        confidence: 0.94,
        severity: 'HIGH',
        explanation: 'Detected asphalt roadway crater posing hazardous conditions for two-wheelers and vehicular traffic.',
        detectedEntities: ['pothole', 'asphalt_damage', 'roadway'],
      };
    }
    return {
      category: 'garbage_dumping',
      confidence: 0.88,
      severity: 'MEDIUM',
      explanation: 'Accumulated solid municipal waste or uncollected garbage.',
      detectedEntities: ['solid_waste', 'uncollected_garbage'],
    };
  }

  public fallbackDraft(category: string, rawDescription: string, location: string, severity: string): DraftResult {
    const categoryTitle = category.replace(/_/g, ' ');
    return {
      summaryEn: `Urgent municipal intervention required regarding ${categoryTitle} at ${location}. Description: ${rawDescription}`,
      summaryKn: `${location} ಬಳಿ ${categoryTitle} ಕುರಿತು ತುರ್ತು ಕ್ರಮ ಅಗತ್ಯವಿದೆ. ವಿವರ: ${rawDescription}`,
      summaryHi: `${location} के पास ${categoryTitle} के संबंध में त्वरित कार्रवाई आवश्यक है। विवरण: ${rawDescription}`,
      actionRequired: 'Inspect site and dispatch emergency field crew for immediate rectification.',
      urgencyRationale: `Rated as ${severity} priority due to civic hazard and public safety impact.`,
    };
  }
}
