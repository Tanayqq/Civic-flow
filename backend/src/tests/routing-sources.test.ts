import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { validateRoutingSources } from '../scripts/validate-routing-sources';

const directory = path.resolve(__dirname, '../../../authority-data');
const registry = JSON.parse(fs.readFileSync(path.join(directory, 'routing-source-registry.json'), 'utf8'));
const categoryCodes = JSON.parse(fs.readFileSync(path.join(directory, 'issue-categories.json'), 'utf8')).map((category: any) => category.code);

describe('Phase 0 routing source safety', () => {
  it('validates the real registry against every application category without enabling a route', () => {
    expect(validateRoutingSources(registry, categoryCodes, '2026-10-19')).toEqual([]);
    expect(registry.runtime_enabled).toBe(false);
    expect(registry.claims.every((claim: any) => !claim.enabled && claim.verification_status === 'UNVERIFIED')).toBe(true);
  });

  it.each([
    ['runtime activation', (data: any) => { data.runtime_enabled = true; }],
    ['claim activation', (data: any) => { data.claims[0].enabled = true; }],
    ['AI self-verification', (data: any) => { Object.assign(data.claims[0], {verification_status:'VERIFIED', verified_by:'AI', blockers:[]}); }],
    ['Codex self-verification', (data: any) => { Object.assign(data.claims[0], {verification_status:'VERIFIED', verified_by:'Codex', blockers:[]}); }],
    ['unresolved human verification', (data: any) => { Object.assign(data.claims[0], {verification_status:'VERIFIED', verified_by:'Sample Reviewer'}); }],
    ['index-only verification', (data: any) => { Object.assign(data.claims[1], {verification_status:'VERIFIED', verified_by:'Sample Reviewer', blockers:[], source_review_status:'SOURCE_CHECKED'}); }],
    ['missing source', (data: any) => { data.claims[0].source_ids.push('missing'); }],
    ['insecure source', (data: any) => { data.sources[0].url = 'http://example.invalid'; }],
    ['credential-bearing source', (data: any) => { data.sources[0].url = 'https://user:password@example.invalid'; }],
    ['missing category audit', (data: any) => { data.category_audits.pop(); }],
    ['more than two questions', (data: any) => { data.category_audits[0].question_ids.push('surface'); }],
    ['unknown question', (data: any) => { data.category_audits[0].question_ids[1] = 'missing'; }],
    ['missing Kannada', (data: any) => { data.questions[0].text.kn = ''; }],
    ['no uncertainty option', (data: any) => { data.questions[0].options.pop(); }],
    ['duplicate source ID', (data: any) => { data.sources.push(data.sources[0]); }],
    ['impossible review date', (data: any) => { data.checked_on = '2026-02-30'; }],
    ['future review date', (data: any) => { data.checked_on = '2027-01-01'; }],
  ])('rejects %s', (_label, mutate) => {
    const sample = structuredClone(registry);
    mutate(sample);
    expect(validateRoutingSources(sample, categoryCodes, '2026-10-19').length).toBeGreaterThan(0);
  });
});
