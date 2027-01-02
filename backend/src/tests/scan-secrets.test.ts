import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { isIgnored, scanFile } from '../scripts/scan-secrets';

// Fake keys are put together at run time, so this file never contains anything that looks like a real one.
const letters = (n: number) => 'aB3dE5gH7j'.repeat(10).slice(0, n);
let folder = '';
const scan = (text: string) => {
  const file = path.join(folder, 'config.txt');
  fs.writeFileSync(file, text);
  return scanFile(file);
};

describe('secret scan before a push', () => {
  beforeAll(() => { folder = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-')); });
  afterAll(() => { fs.rmSync(folder, { recursive: true }); });

  it.each([
    ['Groq API Key', 'AI_API_KEY=' + 'gsk' + '_' + letters(52)],
    ['OpenAI API Key', 'key: ' + 'sk' + '-proj-' + letters(40)],
    ['AWS Access Key', 'AKI' + 'A' + 'ABCDEFGH12345678'],
    ['GitHub Personal Access Token', 'gh' + 'p_' + letters(36)],
    ['GitLab Personal Access Token', 'glp' + 'at-' + letters(20)],
    ['Private Key', '-----BEGIN ' + 'PRIVATE KEY-----'],
    ['Generic Secret Token Pattern', 'jwt_' + `secret: "${letters(40)}"`],
  ])('finds a %s and says where, without repeating it', (name, secret) => {
    const found = scan(`first line\n${secret}\n`);
    expect(found).toEqual([{ line: 2, name }]);
  });

  it('accepts ordinary text and documented placeholders', () => {
    expect(scan('AI_API_KEY=\nJWT_SECRET="your_' + letters(40) + '"\nconst task = "desk-chair";')).toEqual([]);
  });

  it('skips build output and local settings, but not files whose name merely contains those letters', () => {
    expect(['backend/dist/app.js', 'node_modules/x/index.js', 'backend/.env', 'frontend\\.env.local'].filter(p => !isIgnored(p))).toEqual([]);
    expect(['authority-data/districts.json', 'docs/distance.md', 'src/env.ts'].filter(isIgnored)).toEqual([]);
  });
});
