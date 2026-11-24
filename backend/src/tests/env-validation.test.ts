import { describe, it, expect } from 'vitest';
import { envSchema } from '../config/env';

describe('Environment Variable Startup Validation (Doc 23 & Requirement 1)', () => {
  const baseValidDevEnv = {
    DATABASE_URL: 'postgresql://civicflow:secret@localhost:5432/civicflow_dev?schema=public',
    PORT: '4000',
    NODE_ENV: 'development',
    JWT_SECRET: 'this_is_a_very_secure_random_jwt_secret_with_more_than_32_characters',
    FRONTEND_URL: 'http://localhost:5173',
    CORS_ORIGINS: 'http://localhost:5173,https://civicflow.vercel.app',
    STORAGE_PROVIDER: 'local',
  };

  const baseValidProdEnv = {
    DATABASE_URL: 'postgresql://civicflow:secret@ep-xyz.neon.tech:5432/civicflow_prod?sslmode=require',
    DIRECT_URL: 'postgresql://civicflow:secret@ep-xyz-direct.neon.tech:5432/civicflow_prod?sslmode=require',
    PORT: '4000',
    NODE_ENV: 'production',
    JWT_SECRET: 'random_secure_production_secret_key_exceeding_32_characters_strictly',
    FRONTEND_URL: 'https://civicflow.vercel.app',
    CORS_ORIGINS: 'https://civicflow.vercel.app,https://api.civicflow.in',
    STORAGE_PROVIDER: 's3',
    S3_ENDPOINT: 'https://xyz.r2.cloudflarestorage.com',
    S3_BUCKET_NAME: 'civicflow-evidence-production',
    S3_ACCESS_KEY_ID: 'AKIA_PRODUCTION_KEY',
    S3_SECRET_ACCESS_KEY: 'production_secret_access_key',
    S3_REGION: 'auto',
    COOKIE_SAME_SITE: 'none',
    COOKIE_SECURE: 'true',
  };

  it('validates optional CONTACT_EMAIL without inventing a default address',()=>{expect(envSchema.parse(baseValidDevEnv).CONTACT_EMAIL).toBe('');expect(envSchema.parse({...baseValidDevEnv,CONTACT_EMAIL:' privacy@example.test '}).CONTACT_EMAIL).toBe('privacy@example.test');for(const pasted of ['"privacy@example.test"',"'privacy@example.test'",'mailto:privacy@example.test','CONTACT_EMAIL=privacy@example.test'])expect(envSchema.parse({...baseValidDevEnv,CONTACT_EMAIL:pasted}).CONTACT_EMAIL).toBe('privacy@example.test');const bad=envSchema.safeParse({...baseValidDevEnv,CONTACT_EMAIL:'not-an-email'});expect(bad.success).toBe(true);expect(bad.success&&bad.data.CONTACT_EMAIL).toBe('');});

  it('passes validation with complete valid development configuration', () => {
    const result = envSchema.safeParse(baseValidDevEnv);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PORT).toBe(4000);
      expect(result.data.STORAGE_PROVIDER).toBe('local');
    }
  });

  it('passes validation with complete valid production configuration', () => {
    const result = envSchema.safeParse(baseValidProdEnv);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.STORAGE_PROVIDER).toBe('s3');
      expect(result.data.DIRECT_URL).toBeDefined();
    }
  });

  // Requirement 1.1: In production, refuse STORAGE_PROVIDER=local
  it('refuses to start in production if STORAGE_PROVIDER=local', () => {
    const invalidProd = {
      ...baseValidProdEnv,
      STORAGE_PROVIDER: 'local',
    };
    const result = envSchema.safeParse(invalidProd);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('STORAGE_PROVIDER'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain("STORAGE_PROVIDER cannot be 'local'");
      expect(issue!.message).toContain('S3_ENDPOINT');
      expect(issue!.message).toContain('S3_BUCKET_NAME');
    }
  });

  // Requirement 1.2: In production, refuse empty CORS_ORIGINS or localhost-only
  it('refuses to start in production if CORS_ORIGINS is empty', () => {
    const invalidCORS = {
      ...baseValidProdEnv,
      CORS_ORIGINS: '',
    };
    const result = envSchema.safeParse(invalidCORS);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('CORS_ORIGINS'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('must not be empty');
    }
  });

  it('refuses to start in production if CORS_ORIGINS contains only localhost or 127.0.0.1', () => {
    const localCORS = {
      ...baseValidProdEnv,
      CORS_ORIGINS: 'https://localhost:3000,http://127.0.0.1:5173',
    };
    const result = envSchema.safeParse(localCORS);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('CORS_ORIGINS'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('cannot contain only localhost or 127.0.0.1');
    }
  });

  it('refuses to start in production if CORS origin does not use https://', () => {
    const httpCORS = {
      ...baseValidProdEnv,
      CORS_ORIGINS: 'http://civicflow.vercel.app',
    };
    const result = envSchema.safeParse(httpCORS);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('CORS_ORIGINS'));
      expect(issue!.message).toContain('must use the https:// protocol');
    }
  });

  it('refuses to start in production if CORS origin contains trailing slashes', () => {
    const trailingCORS = {
      ...baseValidProdEnv,
      CORS_ORIGINS: 'https://civicflow.vercel.app/',
    };
    const result = envSchema.safeParse(trailingCORS);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('CORS_ORIGINS'));
      expect(issue!.message).toContain('must not have a trailing slash');
    }
  });

  it('refuses to start in production if CORS origin contains wildcards (*)', () => {
    const wildcardCORS = {
      ...baseValidProdEnv,
      CORS_ORIGINS: 'https://*.vercel.app',
    };
    const result = envSchema.safeParse(wildcardCORS);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('CORS_ORIGINS'));
      expect(issue!.message).toContain('must not contain wildcards');
    }
  });

  // Requirement 1.3: In production, refuse default or placeholder JWT_SECRET
  it('fails validation in production if default development or .env.example placeholder JWT_SECRET is used', () => {
    const knownPlaceholders = [
      'civicflow_development_secret_key_at_least_32_characters',
      'generate_a_random_64_character_secret_string',
      'your_secure_32_character_jwt_secret',
      'c8f1e94a8b7d6205e3f1b4a9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9',
    ];

    for (const placeholder of knownPlaceholders) {
      const prodWithPlaceholder = {
        ...baseValidProdEnv,
        JWT_SECRET: placeholder,
      };
      const result = envSchema.safeParse(prodWithPlaceholder);
      expect(result.success).toBe(false);
      if (!result.success) {
        const issue = result.error.issues.find((i) => i.path.includes('JWT_SECRET'));
        expect(issue).toBeDefined();
        expect(issue!.message).toContain('cannot equal a default development or .env.example placeholder');
      }
    }
  });

  // Requirement 1.4: Port fallback in dev, required in production
  it('falls back to 4000 for PORT in development when not set', () => {
    const { PORT, ...envWithoutPort } = baseValidDevEnv;
    const result = envSchema.safeParse(envWithoutPort);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PORT).toBe(4000);
    }
  });

  it('refuses to start in production if PORT is missing', () => {
    const { PORT, ...prodWithoutPort } = baseValidProdEnv;
    const result = envSchema.safeParse(prodWithoutPort);
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.path.includes('PORT'));
      expect(issue).toBeDefined();
      expect(issue!.message).toContain('PORT environment variable is required in production');
    }
  });

  // Requirement 5: SameSite=none requires Secure=true
  it('fails validation when COOKIE_SAME_SITE=none without COOKIE_SECURE=true', () => {
    const invalidCookieEnv = {
      ...baseValidProdEnv,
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
});
