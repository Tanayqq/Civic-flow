import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { validateRoutingSources } from '../scripts/validate-routing-sources';

const directory = path.resolve(__dirname, '../../../authority-data');
const registry = JSON.parse(fs.readFileSync(path.join(directory, 'routing-source-registry.json'), 'utf8'));
const categoryCodes = JSON.parse(fs.readFileSync(path.join(directory, 'issue-categories.json'), 'utf8')).map((category: any) => category.code);

describe('Phase 0 routing source safety', () => {
  it('validates the real registry against every application category without enabling a route', () => {
    const sources = new Map(registry.sources.map((s: any) => [s.id, s]));
    expect(validateRoutingSources(registry, categoryCodes, '2026-10-22')).toEqual([]);
    const water = sources.get('src-bwssb-public-cms-form') as any;
    expect(water.supports).toContain('Manhole cover damage/missing');
    expect(water.supports).toContain('Water Leakage');
    expect(registry.claims.find((claim:any)=>claim.id==='claim-bwssb-public-cms')).toMatchObject({enabled:false,verification_status:'UNVERIFIED'});
    expect(registry.runtime_enabled).toBe(false);
    expect(registry.claims.every((claim: any) => !claim.enabled && claim.verification_status === 'UNVERIFIED')).toBe(true);
  });

  it('uses the Bengaluru calendar day when UTC is still on the previous date', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-10-21T20:00:00Z'));
      expect(validateRoutingSources(registry,categoryCodes)).toEqual([]);
      vi.setSystemTime(new Date('2026-10-20T20:00:00Z'));
      expect(validateRoutingSources(registry,categoryCodes)).toContain('Source check date cannot be in the future');
    } finally {vi.useRealTimers();}
  });

  it('keeps newly inspected non-railway sources audit-only and records unusable destinations', () => {
    const sources = new Map(registry.sources.map((s: any) => [s.id, s]));
    expect((sources.get('src-bwssb-live-services') as any).does_not_establish).toContain('Central Stores');
    expect((sources.get('src-bescom-live-services') as any).does_not_establish).toContain('Reject this destination');
    expect((sources.get('src-sahaaya-live-login') as any).does_not_establish).toContain('Login has not been completed');
    const water = sources.get('src-bwssb-public-cms-form') as any;
    expect(water.supports).toContain('Manhole cover damage/missing');
    expect(water.supports).toContain('Water Leakage');
    expect(registry.claims.find((claim:any)=>claim.id==='claim-bwssb-public-cms')).toMatchObject({enabled:false,verification_status:'UNVERIFIED'});
    expect(registry.runtime_enabled).toBe(false);
    expect(registry.claims.every((claim: any) => claim.enabled === false)).toBe(true);
  });

  it.each(['src-gba-live-citizen-entry','src-sahaaya-live-login','src-bwssb-live-services','src-bescom-live-services'])('rejects using a browser observation as authority verification: %s', id => {
    const sample = structuredClone(registry);
    Object.assign(sample.claims[1], {source_ids:[id],source:sample.sources.find((s:any)=>s.id===id).url,verification_status:'VERIFIED',verified_by:'AI',blockers:[],source_review_status:'SOURCE_CHECKED'});
    expect(validateRoutingSources(sample,categoryCodes,'2026-10-22').length).toBeGreaterThan(0);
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
    expect(validateRoutingSources(sample, categoryCodes, '2026-10-22').length).toBeGreaterThan(0);
  });
});
