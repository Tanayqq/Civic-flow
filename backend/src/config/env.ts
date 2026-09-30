import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  DATABASE_URL: z.string().url('DATABASE_URL must be a valid PostgreSQL connection string'),
  PORT: z.string().default('4000').transform((val) => parseInt(val, 10)),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long for cryptographic security'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  // Provider-Agnostic AI Configuration (Groq for dev, Nebius Token Factory for submission)
  AI_BASE_URL: z.string().default('https://api.groq.com/openai/v1'),
  AI_API_KEY: z.string().optional(),
  MODEL_FAST: z.string().default('llama-3.1-8b-instant'),
  MODEL_DRAFT: z.string().default('llama-3.3-70b-versatile'),
  MODEL_VISION: z.string().default('llama-3.2-11b-vision-preview'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment variables configuration:');
  console.error(parsedEnv.error.format());
  throw new Error('Environment variable validation failed. Terminating process.');
}

export const env = parsedEnv.data;
