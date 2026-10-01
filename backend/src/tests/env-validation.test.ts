import { describe, it, expect } from 'vitest';
import { envSchema } from '../config/env';

describe('Environment Variable Startup Validation (Doc 23)', () => {
  const baseValidEnv = {
    DATABASE_URL: 'postgresql://civicflow:secret@localhost:5432/civicflow_dev?schema=public',
    PORT: '4000',
    NODE_ENV: 'development',
    JWT_SECRET: 'this_is_a_very_secure_random_jwt_secret_with_more_than_32_characters',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173,https://civicflow.vercel.app',
    STORAGE_PROVIDER: 'local',
  };

  it('passes validation with complete valid configuration', () => {
    const result = envSchema.safeParse(baseValidEnv);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PORT).toBe(4000);
      expect(result.data.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://civicflow.vercel.app']);
      expect(result.data.STORAGE_PROVIDER).toBe('local');
    }
  });

  it('fails validation when DATABASE_URL is not a valid URL', () => {
    const invalidEnv = { ...baseValidEnv, DATABASE_URL: 'not-a-valid-postgres-url' };
    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('DATABASE_URL'));
      expect(issue).toBeDefined();
    }
  });

  it('fails validation when JWT_SECRET is less than 32 characters', () => {
    const invalidEnv = { ...baseValidEnv, JWT_SECRET: 'short_secret' };
    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('at least 32 characters');
    }
  });

  it('fails validation when STORAGE_PROVIDER=s3 but S3 credentials are missing', () => {
    const s3MissingEnv = {
      ...baseValidEnv,
      STORAGE_PROVIDER: 's3',
      // Missing S3_BUCKET_NAME, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
    };
    const result = envSchema.safeParse(s3MissingEnv);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('S3_BUCKET_NAME');
      expect(paths).toContain('S3_ACCESS_KEY_ID');
      expect(paths).toContain('S3_SECRET_ACCESS_KEY');
    }
  });

  it('passes validation when STORAGE_PROVIDER=s3 with all required S3 credentials', () => {
    const s3ValidEnv = {
      ...baseValidEnv,
      STORAGE_PROVIDER: 's3',
      S3_BUCKET_NAME: 'civicflow-evidence-production',
      S3_ACCESS_KEY_ID: 'AKIA_SAMPLE_KEY_ID',
      S3_SECRET_ACCESS_KEY: 'secret_sample_access_key',
      S3_REGION: 'auto',
    };
    const result = envSchema.safeParse(s3ValidEnv);
    expect(result.success).toBe(true);
  });

  it('fails validation when COOKIE_SAME_SITE=none without COOKIE_SECURE=true', () => {
    const invalidCookieEnv = {
      ...baseValidEnv,
      NODE_ENV: 'production',
      JWT_SECRET: 'production_secret_not_default_and_over_32_characters_long',
      COOKIE_SAME_SITE: 'none',
      COOKIE_SECURE: 'false',
    };
    const result = envSchema.safeParse(invalidCookieEnv);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('COOKIE_SECURE'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('modern browsers reject SameSite=None without Secure');
    }
  });

  it('fails validation in production if default development JWT_SECRET is used', () => {
    const prodDevSecretEnv = {
      ...baseValidEnv,
      NODE_ENV: 'production',
      JWT_SECRET: 'civicflow_development_secret_key_at_least_32_characters',
    };
    const result = envSchema.safeParse(prodDevSecretEnv);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('Cannot use default development JWT_SECRET in production');
    }
  });
});
