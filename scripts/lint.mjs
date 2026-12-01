import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

const REQUIRED_REPO_FILES = [
  '.gitignore',
  '.gitattributes',
  '.env.example',
  '.github/workflows/ci.yml',
  '.github/workflows/deploy-pages.yml',
  '.github/workflows/release.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  'README.md',
  'CONTRIBUTING.md',
  'CHANGELOG.md',
  'LICENSE',
  'package.json',
  'vercel.json',
  'netlify.toml',
  'Dockerfile',
];

const JSON_FILES_TO_VALIDATE = [
  'package.json',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  'vercel.json',
  'public/manifest.webmanifest',
];

function walkSourceFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

const errors = [];

// 1. Verify required repository & CI/deployment scaffolding exists
for (const rel of REQUIRED_REPO_FILES) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    errors.push(`Missing required repository file: ${rel}`);
  }
}

// 2. Validate JSON manifests parse cleanly
for (const rel of JSON_FILES_TO_VALIDATE) {
  const full = path.join(ROOT, rel);
  try {
    JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in ${rel}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// 3. Static security, hygiene & code-quality rules over src/
const sourceFiles = walkSourceFiles(SRC_DIR);
for (const file of sourceFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const isTest = rel.includes('__tests__') || rel.endsWith('.test.ts') || rel.endsWith('.test.tsx');
  const isLogger = rel === 'src/utils/logger.ts';

  if (/\b(eval|Function)\s*\(/.test(content) || /\bdangerouslySetInnerHTML\b/.test(content) || /\.innerHTML\s*=/.test(content)) {
    errors.push(`Unsafe DOM/code evaluation pattern detected in ${rel}`);
  }

  if (/@ts-ignore\b|@ts-nocheck\b/.test(content)) {
    errors.push(`TypeScript suppression directive (@ts-ignore/@ts-nocheck) forbidden in ${rel}`);
  }

  if (!isTest && !isLogger && /\bconsole\.(log|debug)\s*\(/.test(content)) {
    errors.push(`Raw console.log/debug detected in ${rel} (use structured logger from src/utils/logger.ts)`);
  }
}

if (errors.length > 0) {
  console.error(`Lint check failed with ${errors.length} issue(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Lint passed: verified ${sourceFiles.length} source files and ${REQUIRED_REPO_FILES.length} repository manifests.`);
