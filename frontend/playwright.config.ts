import { defineConfig, devices } from '@playwright/test';

const origin = 'http://localhost:5180', api = 'http://localhost:4100';
// Uses a browser that is already installed: Edge on Windows, Chrome elsewhere (GitHub's machines have it).
const browser = { channel: process.env.E2E_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chrome') };

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  workers: 2,
  timeout: 60_000, // slow machines; each step still waits for something real, never for a fixed time
  expect: { timeout: 10_000 },
  retries: 0, // a test that only passes on a second try is a problem to look at, not to hide
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    baseURL: origin,
    trace: 'retain-on-failure',
    permissions: ['camera', 'geolocation'],
    geolocation: { latitude: 12.9716, longitude: 77.5946, accuracy: 8 },
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...browser } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...browser } },
  ],
  webServer: [
    { command: 'npx tsx e2e-server.ts', cwd: '../backend', url: `${api}/health`, timeout: 120_000, env: { E2E_API_PORT: '4100', E2E_ORIGIN: origin } },
    { command: 'npm run build && npx vite preview --port 5180 --strictPort', url: origin, timeout: 120_000, env: { BACKEND_URL: api } },
  ],
});
