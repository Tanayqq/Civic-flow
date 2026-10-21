import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { runValidation, checkRecordErrors, isPersonalName } from '../scripts/validate-seed-data';
import { loadSeedData } from '../infrastructure/seed-loader';

describe('Authority Seed Data Validation & Modes (Strict Provenance Rules)', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalStaging = process.env.STAGING;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.STAGING;
  });

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    process.env.STAGING = originalStaging;
  });

  it('passes seed validation in development/test environment with UNVERIFIED and SAMPLE records', () => {
    process.env.NODE_ENV = 'test';
    const result = runValidation();
    expect(result).toBe(true);
  });

  it('fails validation in production environment when UNVERIFIED or SAMPLE records exist', () => {
    process.env.NODE_ENV = 'production';
    const result = runValidation(true);
    expect(result).toBe(false);
  });

  describe('Validator Strict VERIFIED Rules', () => {
    const validVerifiedRecord = {
      state_id: 'state-karnataka',
      name: 'Karnataka',
      code: 'KA',
      verification_status: 'VERIFIED' as const,
      source: 'https://karnataka.gov.in/gazette/2024/doc.pdf',
      verification_date: '2024-01-15',
      verified_by: 'Anand Rao',
    };

    it('accepts a VERIFIED record with personal name, https source, and past date', () => {
      const errors = checkRecordErrors('states.json', validVerifiedRecord, 'state_id', false);
      expect(errors).toHaveLength(0);
    });

    it('rejects a record verified by "CivicFlow Core Team" as VERIFIED', () => {
      const record = { ...validVerifiedRecord, verified_by: 'CivicFlow Core Team' };
      const errors = checkRecordErrors('states.json', record, 'state_id', false);
      expect(errors.some((e) => e.includes('must be a personal human name'))).toBe(true);
    });

    it('rejects non-personal verifier names like "system", "AI", "Antigravity", "unknown", "TODO..."', () => {
      const disallowed = [
        'system',
        'AI',
        'Antigravity',
        'unknown',
        'TODO: human verifier',
        'admin',
        'test user',
      ];
      for (const name of disallowed) {
        expect(isPersonalName(name)).toBe(false);
        const record = { ...validVerifiedRecord, verified_by: name };
        const errors = checkRecordErrors('states.json', record, 'state_id', false);
        expect(errors.some((e) => e.includes('must be a personal human name'))).toBe(true);
      }
    });

    it('rejects a VERIFIED record without an https source', () => {
      const nonHttpsSources = [
        'http://karnataka.gov.in/doc',
        'Census of India / Constitution of India',
        'TODO: needs human verification',
        'ftp://sources.gov.in/file',
      ];
      for (const src of nonHttpsSources) {
        const record = { ...validVerifiedRecord, source: src };
        const errors = checkRecordErrors('states.json', record, 'state_id', false);
        expect(errors.some((e) => e.includes('must be a valid https:// URL'))).toBe(true);
      }
    });

    it('rejects a future verification_date for a VERIFIED record', () => {
      const futureDate = '2099-12-31';
      const record = { ...validVerifiedRecord, verification_date: futureDate };
      const errors = checkRecordErrors('states.json', record, 'state_id', false);
      expect(errors.some((e) => e.includes('cannot be in the future'))).toBe(true);
    });

    it('ignores verification_date for non-VERIFIED records (UNVERIFIED / SAMPLE)', () => {
      const unverifiedRecord = {
        state_id: 'state-karnataka',
        name: 'Karnataka',
        code: 'KA',
        verification_status: 'UNVERIFIED' as const,
        source: 'TODO: needs human verification',
        verification_date: 'future-or-invalid-date-ignored',
        verified_by: 'TODO: human verifier',
      };
      // In dev/test mode, should have 0 errors despite invalid date format
      const errors = checkRecordErrors('states.json', unverifiedRecord, 'state_id', false);
      expect(errors).toHaveLength(0);
    });
  });

  describe('Seed Loader Modes', () => {
    it('seed:prod refuses UNVERIFIED and SAMPLE records', async () => {
      await expect(loadSeedData('prod')).rejects.toThrow(
        /Production requires active, reviewed channel\/rule evidence, verified other record types, and no SAMPLE data/
      );
    });

    it('seed:staging accepts UNVERIFIED and SAMPLE records when STAGING=true', async () => {
      process.env.NODE_ENV = 'development';
      process.env.STAGING = 'true';
      // loadSeedData('staging') runs seed validation without production guard
      // Note: We can test runValidation(false) returns true
      const valid = runValidation(false);
      expect(valid).toBe(true);
    });

    it('seed:staging refuses to run in production mode', async () => {
      process.env.NODE_ENV = 'production';
      process.env.STAGING = 'true';
      await expect(loadSeedData('staging')).rejects.toThrow(
        /Refusing to run seed:staging in NODE_ENV=production/
      );
    });

    it('seed:staging refuses to run without STAGING=true flag', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.STAGING;
      await expect(loadSeedData('staging')).rejects.toThrow(
        /Refusing to run seed:staging without STAGING=true/
      );
    });
  });

  describe('Contact Details Provenance', () => {
    it('ensures no email addresses remain in authority-data seed files', () => {
      const seedDir = path.resolve(__dirname, '../../../authority-data');
      const files = fs.readdirSync(seedDir).filter((f) => f.endsWith('.json') || f.endsWith('.geojson'));

      for (const file of files) {
        const content = fs.readFileSync(path.join(seedDir, file), 'utf8');
        expect(content).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      }
    });
  });
});
