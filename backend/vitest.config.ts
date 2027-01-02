import { defineConfig } from 'vitest/config';
import { testEnvironment } from './test-database';

export default defineConfig({
  test: {
    include: ['src/tests/**/*.test.ts'],
    globalSetup: './vitest.global-setup.ts',
    env: testEnvironment(),
    coverage: { include: ['src/**'], exclude: ['src/tests/**'], reporter: ['text', 'json-summary'] },
  },
});
