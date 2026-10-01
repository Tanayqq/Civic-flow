import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const envSchema = z
  .object({
    DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection string'),
    PORT: z
      .string()
      .default('4000')
      .transform((val) => parseInt(val, 10)),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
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
    AI_BASE_URL: z.string().default('https://api.groq.com/openai/v1'),
    AI_API_KEY: z.string().optional(),
    MODEL_FAST: z.string().default('llama-3.1-8b-instant'),
    MODEL_DRAFT: z.string().default('llama-3.3-70b-versatile'),
    MODEL_VISION: z.string().default('llama-3.2-11b-vision-preview'),
  })
  .superRefine((data, ctx) => {
    // 1. If STORAGE_PROVIDER is 's3', validate S3 parameters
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

    // 2. Browser cookie security validation: SameSite=None requires Secure=true
    if (data.COOKIE_SAME_SITE === 'none' && !data.COOKIE_SECURE && data.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message:
          'COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none" (modern browsers reject SameSite=None without Secure)',
      });
    }

    // 3. In production, prevent default sample JWT_SECRET
    if (data.NODE_ENV === 'production') {
      if (data.JWT_SECRET === 'civicflow_development_secret_key_at_least_32_characters') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'Cannot use default development JWT_SECRET in production environment',
        });
      }
    }
  });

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
