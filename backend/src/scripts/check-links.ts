import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../');

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.gemini',
  'coverage',
  '.next',
]);

const IGNORED_FILES = new Set([
  'package-lock.json',
]);

const URL_REGEX = /https?:\/\/[^\s"'`<>]+(?:\([^\s"'`<>]*\)|[^\s"'`<>.,;:])/g;

interface LinkMatch {
  file: string;
  line: number;
  url: string;
}

function scanDir(dir: string, results: LinkMatch[]) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        scanDir(path.join(dir, entry.name), results);
      }
    } else if (entry.isFile()) {
      if (IGNORED_FILES.has(entry.name)) continue;
      if (/\.(png|jpg|jpeg|gif|ico|webp|svg|woff|woff2|ttf|eot)$/i.test(entry.name)) continue;

      const fullPath = path.join(dir, entry.name);
      const relPath = path.relative(REPO_ROOT, fullPath).replace(/\\/g, '/');

      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');
        lines.forEach((lineText, idx) => {
          let match: RegExpExecArray | null;
          const re = new RegExp(URL_REGEX);
          while ((match = re.exec(lineText)) !== null) {
            const rawUrl = match[0];
            if (rawUrl.includes('localhost') || rawUrl.includes('127.0.0.1')) continue;
            if (rawUrl.includes('w3.org/2000/svg')) continue;
            results.push({
              file: relPath,
              line: idx + 1,
              url: rawUrl,
            });
          }
        });
      } catch {
        // Skip unreadable files
      }
    }
  }
}

export function runCheckLinks() {
  const results: LinkMatch[] = [];
  scanDir(REPO_ROOT, results);

  console.log(`\n======================================================`);
  console.log(`CivicFlow External Link Report (${results.length} links found)`);
  console.log(`NOTE: Links must be verified manually in a browser.`);
  console.log(`======================================================\n`);

  for (const item of results) {
    console.log(`${item.file}:${item.line} -> ${item.url}`);
  }

  console.log(`\nTotal external URLs: ${results.length}`);
  console.log(`NOTE: Links must be verified manually in a browser.\n`);
}

if (require.main === module) {
  runCheckLinks();
}
