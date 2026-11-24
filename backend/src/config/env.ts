import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Read known sample secrets from .env.example to forbid them in production
function getDisallowedSampleSecrets(): string[] {
  const disallowed = new Set<string>([
    'civicflow_development_secret_key_at_least_32_characters',
    'generate_a_random_64_character_secret_string',
    'your_secure_32_character_jwt_secret',
    'c8f1e94a8b7d6205e3f1b4a9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9',
  ]);

  try {
    const envExamplePath = path.resolve(__dirname, '../../.env.example');
    if (fs.existsSync(envExamplePath)) {
      const content = fs.readFileSync(envExamplePath, 'utf8');
      const jwtMatch = content.match(/JWT_SECRET="?([^"\n]+)"?/);
      if (jwtMatch && jwtMatch[1]) {
        disallowed.add(jwtMatch[1].trim());
      }
    }
  } catch {
    // If .env.example cannot be read, fallback to hardcoded list
  }

  return Array.from(disallowed);
}

export const envSchema = z
  .object({
    DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection string (pooled or direct)'),
    DIRECT_URL: z.string().url('DIRECT_URL must be a valid direct PostgreSQL connection string').optional(),
    PORT: z.string().optional(),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    STAGING: z
      .string()
      .default('false')
      .transform((val) => val === 'true'),
    JWT_SECRET: z
      .string()
      .min(32, 'JWT_SECRET must be at least 32 characters long for cryptographic security'),
    FRONTEND_URL: z.string().default('http://localhost:5173'),

    // CORS Allowed Origins (comma-separated list of origins)
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((val) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      ),

    // Cookie Settings
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_SECURE: z
      .string()
      .default('false')
      .transform((val) => val === 'true'),
    COOKIE_DOMAIN: z.string().optional(),

    // Storage Provider Configuration
    NEARBY_RADIUS_METERS: z.coerce.number().min(10).max(250).default(50),
    // Optional, so a bad value must not block startup: clean common paste mistakes, else drop it with a warning.
    CONTACT_EMAIL: z.string().default('').transform(v=>{const c=v.trim().replace(/^CONTACT_EMAIL\s*=\s*/i,'').replace(/^(["'])(.*)\1$/,'$2').trim().replace(/^mailto:/i,'').trim();if(c===''||z.string().email().safeParse(c).success)return c;console.warn('[env] CONTACT_EMAIL is not a well-formed email; privacy contact disabled.');return '';}),
    STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
    S3_ENDPOINT: z.string().optional(),
    S3_BUCKET_NAME: z.string().optional(),
    S3_REGION: z.string().default('auto'),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: z
      .string()
      .default('false')
      .transform((val) => val === 'true'),

    // Provider-Agnostic AI Configuration (OpenAI-compatible)
    // Groq retires models often; check https://console.groq.com/docs/deprecations before relying on a model ID. Model IDs are configured only via environment variables.
    AI_BASE_URL: z.string().default('https://api.groq.com/openai/v1'),
    AI_API_KEY: z.string().optional(),
    MODEL_FAST: z.string().default('openai/gpt-oss-20b'),
    MODEL_DRAFT: z.string().default('openai/gpt-oss-120b'),
    MODEL_VISION: z.string().default('qwen/qwen3.8-27b'),

    // AI Quota & Rate Limiting Controls
    AI_RATE_LIMIT_HOURLY: z.coerce.number().positive().default(30),
    AI_DAILY_GLOBAL_CAP: z.coerce.number().positive().default(1000),

    // Optional Reverse Geocoding Configuration (Geoapify)
    GEOCODING_PROVIDER: z.enum(['disabled', 'geoapify']).default('disabled'),
    GEOAPIFY_API_KEY: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const isProduction = data.NODE_ENV === 'production';

    // 0. In production, PORT is required (Render sets it automatically)
    if (isProduction && (!data.PORT || data.PORT.trim() === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PORT'],
        message: 'PORT environment variable is required in production (Render sets this automatically)',
      });
    }

    // 1. In production, refuse STORAGE_PROVIDER=local (Render disk is ephemeral)
    if (isProduction && data.STORAGE_PROVIDER === 'local') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STORAGE_PROVIDER'],
        message:
          "In production, STORAGE_PROVIDER cannot be 'local' (host disk is ephemeral). Set STORAGE_PROVIDER='s3' and configure S3_ENDPOINT, S3_BUCKET_NAME, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.",
      });
    }

    // 2. Validate S3 parameters if STORAGE_PROVIDER is 's3'
    if (data.STORAGE_PROVIDER === 's3') {
      if (!data.S3_BUCKET_NAME || data.S3_BUCKET_NAME.trim() === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_BUCKET_NAME'],
          message: 'S3_BUCKET_NAME is required when STORAGE_PROVIDER is set to s3',
        });
      }
      if (!data.S3_ACCESS_KEY_ID || data.S3_ACCESS_KEY_ID.trim() === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_ACCESS_KEY_ID'],
          message: 'S3_ACCESS_KEY_ID is required when STORAGE_PROVIDER is set to s3',
        });
      }
      if (!data.S3_SECRET_ACCESS_KEY || data.S3_SECRET_ACCESS_KEY.trim() === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_SECRET_ACCESS_KEY'],
          message: 'S3_SECRET_ACCESS_KEY is required when STORAGE_PROVIDER is set to s3',
        });
      }
    }

    // 3. In production, validate CORS_ORIGINS
    if (isProduction) {
      if (!data.CORS_ORIGINS || data.CORS_ORIGINS.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'In production, CORS_ORIGINS must not be empty.',
        });
      } else {
        const nonLocalOrigins = data.CORS_ORIGINS.filter(
          (origin) => !origin.includes('localhost') && !origin.includes('127.0.0.1')
        );

        if (nonLocalOrigins.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['CORS_ORIGINS'],
            message: 'In production, CORS_ORIGINS cannot contain only localhost or 127.0.0.1 origins.',
          });
        }

        for (const origin of data.CORS_ORIGINS) {
          if (!origin.startsWith('https://')) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['CORS_ORIGINS'],
              message: `In production, CORS origin '${origin}' must use the https:// protocol.`,
            });
          }
          if (origin.endsWith('/')) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['CORS_ORIGINS'],
              message: `In production, CORS origin '${origin}' must not have a trailing slash.`,
            });
          }
          if (origin.includes('*')) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['CORS_ORIGINS'],
              message: `In production, CORS origin '${origin}' must not contain wildcards (*).`,
            });
          }
        }
      }
    }

    // 4. In production, check JWT_SECRET
    if (isProduction) {
      const disallowed = getDisallowedSampleSecrets();
      if (disallowed.includes(data.JWT_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'In production, JWT_SECRET cannot equal a default development or .env.example placeholder value.',
        });
      }
    }

    // 5. Browser cookie security validation: SameSite=None requires Secure=true
    if (data.COOKIE_SAME_SITE === 'none' && !data.COOKIE_SECURE && data.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message:
          'COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none" (modern browsers reject SameSite=None without Secure)',
      });
    }

    // 6. Validate GEOAPIFY_API_KEY if GEOCODING_PROVIDER is set to geoapify
    if (data.GEOCODING_PROVIDER === 'geoapify' && (!data.GEOAPIFY_API_KEY || data.GEOAPIFY_API_KEY.trim() === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GEOAPIFY_API_KEY'],
        message: 'GEOAPIFY_API_KEY is required when GEOCODING_PROVIDER is set to geoapify',
      });
    }
  })
  .transform((data) => ({
    ...data,
    PORT: data.PORT ? parseInt(data.PORT, 10) : 4000,
  }));

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('\n======================================================');
  console.error(' [FATAL] STARTUP ENVIRONMENT VALIDATION FAILED        ');
  console.error('======================================================');
  const issues = parsedEnv.error.issues;
  issues.forEach((issue) => {
    const field = issue.path.join('.');
    console.error(`  - [${field}]: ${issue.message}`);
  });
  console.error('======================================================\n');
  throw new Error('Environment variable validation failed. Terminating process.');
}

export const env = parsedEnv.data;
