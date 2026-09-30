import { describe, it, expect } from 'vitest';
import { runValidation } from '../scripts/validate-seed-data';

describe('Authority Seed Data Validation', () => {
  it('passes seed validation in development/test environment', () => {
    process.env.NODE_ENV = 'test';
    const result = runValidation();
    expect(result).toBe(true);
  });

  it('fails validation in production environment when SAMPLE records exist (Requirement 1)', () => {
    process.env.NODE_ENV = 'production';
    const result = runValidation();
    expect(result).toBe(false);
    // Reset back to test
    process.env.NODE_ENV = 'test';
  });
});
