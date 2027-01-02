import fs from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../../');

// Patterns that indicate real leaked secrets
const SECRET_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'OpenAI API Key', regex: /sk-[a-zA-Z0-9_-]{24,}/ },
  { name: 'Groq API Key', regex: /gsk_[a-zA-Z0-9]{24,}/ },
  { name: 'AWS Access Key', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'GitHub Personal Access Token', regex: /(?:ghp|gho|ghu|ghs|ghr)_[a-zA-Z0-9]{36,}/ },
  { name: 'GitLab Personal Access Token', regex: /glpat-[a-zA-Z0-9\-]{20,}/ },
  { name: 'Generic Secret Token Pattern', regex: /(?:api[_-]?key|secret[_-]?key|jwt[_-]?secret)\s*[:=]\s*["']([a-zA-Z0-9+/=_-]{32,})["']/i },
];

const IGNORED_PATHS = [
  'node_modules',
  'dist',
  '.git',
  '.env.example', // Documentation templates are allowed
  'scan-secrets.ts', // Scanner itself
  'env-validation.test.ts', // Unit test mock fixtures
  '.env', // Untracked local env files are ignored from commit checks; verified separately
];

/** Whole path parts only: "dist" must not also skip authority-data/districts.json. */
export const isIgnored = (relPath: string) => relPath.split(/[\\/]/).some((part) => IGNORED_PATHS.includes(part) || (part.startsWith('.env.') && part !== '.env.example'));

export function scanFile(filePath: string): Array<{ line: number; name: string }> {
  const findings: Array<{ line: number; name: string }> = [];
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split('\n');

    lines.forEach((line, index) => {
      // Skip comments or placeholders containing 'sample', 'placeholder', 'your_', 'development', 'generate'
      const lower = line.toLowerCase();
      if (
        lower.includes('sample') ||
        lower.includes('placeholder') ||
        lower.includes('your_') ||
        lower.includes('test_') ||
        lower.includes('test-') ||
        lower.includes('example') ||
        lower.includes('generate_a_random') ||
        lower.includes('civicflow_development_secret')
      ) {
        return;
      }

      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(line)) {
          findings.push({ line: index + 1, name: pattern.name });
        }
      }
    });
  } catch {
    // Ignore unreadable or binary files
  }
  return findings;
}

function walkDir(dir: string, fileList: string[] = []): string[] {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const relPath = path.relative(REPO_ROOT, fullPath);

    if (isIgnored(relPath)) {
      continue;
    }

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      walkDir(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

export function runSecretScan(): boolean {
  console.log('--- Running Secret Hygiene Scan ---');

  let hasLeak = false;

  // 1. Verify git is not tracking any real .env files
  try {
    const { execSync } = require('child_process');
    const trackedFiles = execSync('git ls-files', { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n');
    const trackedEnvFiles = trackedFiles.filter(
      (f: string) => f.includes('.env') && !f.endsWith('.env.example')
    );

    if (trackedEnvFiles.length > 0) {
      hasLeak = true;
      trackedEnvFiles.forEach((f: string) => {
        console.error(`[SECRET HYGIENE ALERT] Git is actively tracking an .env file: ${f}`);
      });
    }
  } catch {
    // Non-fatal if git is not available in environment
  }

  // 2. Scan all files for high-entropy secrets and keys
  const files = walkDir(REPO_ROOT);

  for (const file of files) {
    const findings = scanFile(file);
    if (findings.length > 0) {
      hasLeak = true;
      const relPath = path.relative(REPO_ROOT, file);
      findings.forEach((f) => {
        // Report file and line WITHOUT printing the secret value (Requirement 8)
        console.error(`[SECRET HYGIENE ALERT] Potential ${f.name} detected at ${relPath}:${f.line}`);
      });
    }
  }

  if (hasLeak) {
    console.error('Secret hygiene check FAILED: Potential secrets or tracked env files found.');
    return false;
  }

  console.log(`Scanned ${files.length} files. Zero secrets or tracked env files detected.`);
  return true;
}

if (require.main === module) {
  const success = runSecretScan();
  process.exit(success ? 0 : 1);
}
