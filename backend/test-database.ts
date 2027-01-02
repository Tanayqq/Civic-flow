import { execSync } from 'child_process';
import dotenv from 'dotenv';
import path from 'path';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** The tests create and delete accounts, so they only ever run against their own database on this computer. */
export function testDatabaseUrl(configured: string | undefined, name: string): string {
  const url = new URL(configured || 'postgresql://civicflow:civicflow_password@localhost:5432/civicflow_test?schema=public');
  if (!LOCAL_HOSTS.includes(url.hostname)) throw new Error('Refusing to run tests: DATABASE_URL is not a local database.');
  url.pathname = `/${name}`;
  return url.toString();
}

/** Settings shared by every test run: an own database, and no real AI, maps, photo storage or contact address. */
export function testEnvironment(name = 'civicflow_test'): Record<string, string> {
  const file = dotenv.config({ path: path.resolve(__dirname, '.env'), processEnv: {} }).parsed ?? {};
  const url = testDatabaseUrl(process.env.DATABASE_URL || file.DATABASE_URL, name);
  return {
    NODE_ENV: 'test', DATABASE_URL: url, DIRECT_URL: url, JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
    STORAGE_PROVIDER: 'local', AI_API_KEY: '', GEOCODING_PROVIDER: 'disabled', GEOAPIFY_API_KEY: '', CONTACT_EMAIL: '', STAGING: 'false',
  };
}

/** Creates the database if needed, then applies migrations and the authority seed. Safe to repeat. */
export function prepareTestDatabase(env: Record<string, string>) {
  for (const command of ['npx prisma migrate deploy', 'npx tsx src/infrastructure/seed-loader.ts']) {
    execSync(command, { cwd: __dirname, env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'inherit'] });
  }
}
