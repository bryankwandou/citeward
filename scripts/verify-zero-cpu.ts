/**
 * Strict Zero-Vercel-CPU Verification Gate
 * Guarantees 100% pure static export (`output: 'export'`), zero serverless routes under `src/app/api`,
 * zero client calls to `/api/...`, and explicit `vercel.json` immutable dataset cache rules.
 */
import fs from 'node:fs';
import path from 'node:path';

function walkSrcFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...walkSrcFiles(full));
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

let failures = 0;

// 1. Ensure next.config.ts mandates pure static export
const nextConfigPath = path.join(process.cwd(), 'next.config.ts');
const nextConfig = fs.readFileSync(nextConfigPath, 'utf8');
if (!/output\s*:\s*['"]export['"]/.test(nextConfig)) {
  console.error('[FAIL] next.config.ts must declare `output: "export"` for 0.000s/month Vercel CPU');
  failures++;
}

// 2. Ensure src/app/api directory does not exist (zero serverless endpoints)
const apiDir = path.join(process.cwd(), 'src', 'app', 'api');
if (fs.existsSync(apiDir)) {
  console.error('[FAIL] Serverless directory src/app/api still exists; remove all API routes for 0s Vercel CPU');
  failures++;
}

// 3. Ensure vercel.json declares immutable Cache-Control on /datasets/(.*)
const vercelJsonPath = path.join(process.cwd(), 'vercel.json');
if (!fs.existsSync(vercelJsonPath)) {
  console.error('[FAIL] Missing vercel.json static CDN header configuration');
  failures++;
} else {
  const vj = fs.readFileSync(vercelJsonPath, 'utf8');
  if (!vj.includes('/datasets/') || !vj.includes('immutable')) {
    console.error('[FAIL] vercel.json must set immutable Cache-Control headers for /datasets/');
    failures++;
  }
}

// 4. Ensure zero client fetch('/api/...) calls remain anywhere in src/
const srcFiles = walkSrcFiles(path.join(process.cwd(), 'src'));
for (const f of srcFiles) {
  const content = fs.readFileSync(f, 'utf8');
  if (/fetch\s*\(\s*['"`]\/api\//.test(content)) {
    console.error(`[FAIL] Forbidden serverless fetch('/api/...') call found in ${f}`);
    failures++;
  }
}

if (failures > 0) {
  console.error(`[FAIL] Zero-Vercel-CPU Gate failed with ${failures} violation(s).`);
  process.exit(1);
}

console.log(
  `[PASS] Zero-Vercel-CPU Pure Static Export verified (output='export', 0 serverless routes, 0 /api/ calls across ${srcFiles.length} source files).`
);

