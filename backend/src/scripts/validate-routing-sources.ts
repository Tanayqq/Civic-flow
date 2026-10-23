import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { checkRecordErrors } from './validate-seed-data';

const text = z.string().trim().min(1);
const bilingual = z.object({ en: text, kn: text }).strict();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');
const httpsUrl = z.string().url().refine(value => {
  const parsed = new URL(value);
  return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
}, 'Source must use HTTPS without embedded credentials');

const registrySchema = z.object({
  version: z.literal(1),
  phase: z.literal('SOURCE_AUDIT'),
  // Source research is not permission to load routing rules into production.
  runtime_enabled: z.literal(false),
  checked_on: date,
  sources: z.array(z.object({
    id: text, url: httpsUrl, publisher: text, published_on: date.optional(),
    access: z.enum(['READ', 'INDEX_ONLY']), supports: text, does_not_establish: text,
  }).strict()).min(1),
  claims: z.array(z.object({
    id: text, kind: z.literal('OFFICIAL_INTAKE_CHANNEL'),
    verification_status: z.enum(['SAMPLE', 'UNVERIFIED', 'VERIFIED']),
    source_review_status: z.enum(['SOURCE_CHECKED', 'PARTIAL', 'SAMPLE']),
    verification_date: date, verified_by: text, source: httpsUrl,
    source_ids: z.array(text).min(1), scope: text, enabled: z.literal(false), blockers: z.array(text),
  }).strict()),
  category_audits: z.array(z.object({
    code: text, candidate_claim_ids: z.array(text), owner_status: z.literal('UNVERIFIED'),
    blockers: z.array(text).min(1), question_ids: z.array(text).min(1).max(2),
  }).strict()),
  questions: z.array(z.object({
    id: text, text: bilingual,
    options: z.array(z.object({ value: text, en: text, kn: text }).strict()).min(2),
  }).strict()),
}).strict();

export function validateRoutingSources(input: unknown, categoryCodes: string[], today = new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Kolkata'})): string[] {
  const parsed = registrySchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`);
  const registry = parsed.data;
  const errors: string[] = [];
  const unique = (values: string[], label: string) => {
    if (new Set(values).size !== values.length) errors.push(`Duplicate ${label}`);
  };
  unique(registry.sources.map(source => source.id), 'source ID');
  unique(registry.claims.map(claim => claim.id), 'claim ID');
  unique(registry.questions.map(question => question.id), 'question ID');
  unique(registry.category_audits.map(category => category.code), 'category code');
  if (registry.checked_on > today) errors.push('Source check date cannot be in the future');
  const sources = new Map(registry.sources.map(source => [source.id, source]));
  const claimIds = new Set(registry.claims.map(claim => claim.id));
  const questionIds = new Set(registry.questions.map(question => question.id));
  for (const claim of registry.claims) {
    errors.push(...checkRecordErrors('routing-source-registry.json', claim, 'id', false));
    unique(claim.source_ids, `source reference in ${claim.id}`);
    if (claim.verification_date > registry.checked_on || claim.verification_date > today) errors.push(`${claim.id}: invalid review chronology`);
    for (const id of claim.source_ids) {
      const source = sources.get(id);
      if (!source) errors.push(`${claim.id}: missing source ${id}`);
      if (claim.verification_status === 'VERIFIED' && source?.access !== 'READ') errors.push(`${claim.id}: VERIFIED requires directly read sources`);
    }
    if (!claim.source_ids.some(id => sources.get(id)?.url === claim.source)) errors.push(`${claim.id}: primary source must be referenced`);
    if (claim.verification_status === 'VERIFIED' && (claim.blockers.length || claim.source_review_status !== 'SOURCE_CHECKED')) {
      errors.push(`${claim.id}: unresolved blockers cannot be VERIFIED`);
    }
  }
  const audited = new Set(registry.category_audits.map(category => category.code));
  for (const code of categoryCodes) if (!audited.has(code)) errors.push(`Missing category audit ${code}`);
  for (const category of registry.category_audits) {
    if (!categoryCodes.includes(category.code)) errors.push(`Unknown category ${category.code}`);
    unique(category.question_ids, `question reference in ${category.code}`);
    unique(category.candidate_claim_ids, `claim reference in ${category.code}`);
    for (const id of category.candidate_claim_ids) if (!claimIds.has(id)) errors.push(`${category.code}: missing claim ${id}`);
    for (const id of category.question_ids) if (!questionIds.has(id)) errors.push(`${category.code}: missing question ${id}`);
  }
  for (const question of registry.questions) {
    unique(question.options.map(option => option.value), `option value in ${question.id}`);
    if (!question.options.some(option => option.value === 'unsure')) errors.push(`${question.id}: must offer unsure`);
  }
  return errors;
}

if (require.main === module) {
  const directory = path.resolve(__dirname, '../../../authority-data');
  const registry = JSON.parse(fs.readFileSync(path.join(directory, 'routing-source-registry.json'), 'utf8'));
  const categories = JSON.parse(fs.readFileSync(path.join(directory, 'issue-categories.json'), 'utf8'));
  const errors = validateRoutingSources(registry, categories.map((category: { code: string }) => category.code));
  if (errors.length) {
    errors.forEach(error => console.error(error));
    process.exitCode = 1;
  } else {
    console.log('Routing source audit valid. Runtime activation is disabled; no database writes performed.');
  }
}
