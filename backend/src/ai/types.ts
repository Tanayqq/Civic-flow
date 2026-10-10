import { z } from 'zod';

export const MunicipalCategoryEnum = z.enum([
  'garbage_dumping',
  'pothole_road_damage',
  'water_leakage_sewage',
  'streetlight_fault',
  'open_manhole',
]);
export type MunicipalCategory = z.infer<typeof MunicipalCategoryEnum>;

export const SeverityEnum = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type SeverityLevel = z.infer<typeof SeverityEnum>;

export const MIN_FIXTURE_SIZE_BYTES = 5 * 1024; // 5 KB minimum required for vision fixtures

export function validateVisionFixture(buffer: Buffer, filePath?: string): void {
  if (buffer.length < MIN_FIXTURE_SIZE_BYTES) {
    throw new Error(
      `Fixture image rejected: ${filePath || 'fixture image'} is ${buffer.length} bytes, which is smaller than the required 5 KB minimum (${MIN_FIXTURE_SIZE_BYTES} bytes).`
    );
  }
}

export const ClassificationResultSchema = z.object({
  category: MunicipalCategoryEnum.nullable().optional(),
  confidence: z.number().min(0).max(1),
  severity: SeverityEnum,
  explanation: z.string(),
  detectedEntities: z.array(z.string()).default([]),
  source: z.enum(['model', 'fallback']).default('model'),
});
export type ClassificationResult = z.infer<typeof ClassificationResultSchema>;

export * from './fixture-validator';

export const DraftResultSchema = z.object({
  summaryEn: z.string(),
  summaryKn: z.string(),
  summaryHi: z.string().optional(),
  actionRequired: z.string(),
  urgencyRationale: z.string(),
  source: z.enum(['model', 'fallback']).default('model'),
});
export type DraftResult = z.infer<typeof DraftResultSchema>;

export interface AiModule {
  classifyIssue(
    text: string,
    metadata?: { location?: string; hasPhoto?: boolean; photoBase64?: string }
  ): Promise<ClassificationResult>;
  draftComplaint(category: string, rawDescription: string, location: string, severity: string): Promise<DraftResult>;
}
