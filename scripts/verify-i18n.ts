/**
 * Full-Site i18n Parity & Design Anti-Pattern Auditor
 * Verifies all 8 locales in DICTIONARIES, verifies useI18n wiring across all 9 UI files,
 * and bans `transition-all` across src/app and src/components.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DICTIONARIES, LocaleCode } from '../src/lib/i18n';

const EXPECTED_LOCALES: LocaleCode[] = ['en', 'id', 'es', 'ja', 'de', 'fr', 'zh', 'ar'];

function collectLeafPaths(obj: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof obj === 'string') {
    out.set(prefix, obj);
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const next = prefix ? `${prefix}.${k}` : k;
      for (const [pk, pv] of collectLeafPaths(v, next)) {
        out.set(pk, pv);
      }
    }
  }
  return out;
}

function walkUiFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...walkUiFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

let failures = 0;

// 1. Verify all 8 locales exist and match English recursive schema cleanly
const enMap = collectLeafPaths(DICTIONARIES.en);
for (const loc of EXPECTED_LOCALES) {
  const dict = DICTIONARIES[loc];
  if (!dict) {
    console.error(`[FAIL] Missing locale dictionary: ${loc}`);
    failures++;
    continue;
  }
  const locMap = collectLeafPaths(dict);
  for (const [key] of enMap) {
    const val = locMap.get(key);
    if (typeof val !== 'string' || val.trim().length === 0) {
      console.error(`[FAIL] Locale "${loc}" missing or empty key "${key}"`);
      failures++;
    }
  }
  for (const [key] of locMap) {
    if (!enMap.has(key)) {
      console.error(`[FAIL] Locale "${loc}" has extra key "${key}" not present in en`);
      failures++;
    }
  }
}

// 2. Verify non-English locales translate core page & UI phrases distinctly
const DISTINCT_CHECK_KEYS = [
  'landing.headlineLine1',
  'landing.ctaStudio',
  'studio.overallSimilarity',
  'footer.summary',
];
for (const loc of EXPECTED_LOCALES.filter((l) => l !== 'en')) {
  const locMap = collectLeafPaths(DICTIONARIES[loc]);
  for (const k of DISTINCT_CHECK_KEYS) {
    if (locMap.get(k) === enMap.get(k)) {
      console.error(`[FAIL] Locale "${loc}" key "${k}" fell back to English verbatim`);
      failures++;
    }
  }
}

// 3. Verify all 9 UI files import useI18n and consume `t.`
const REQUIRED_UI_FILES = [
  'src/components/SiteHeader.tsx',
  'src/components/SiteFooter.tsx',
  'src/app/page.tsx',
  'src/components/FeedbackStudio.tsx',
  'src/app/benchmark/page.tsx',
  'src/components/AntiAiParaphraseStudio.tsx',
  'src/app/matrix/page.tsx',
  'src/app/verify/page.tsx',
  'src/app/deck/page.tsx',
];
for (const rel of REQUIRED_UI_FILES) {
  const full = path.join(process.cwd(), rel);
  const content = fs.readFileSync(full, 'utf8');
  if (!content.includes('useI18n') || !/\bt\./.test(content)) {
    console.error(`[FAIL] Missing useI18n() or t.* binding in ${rel}`);
    failures++;
  }
}

// 4. Verify zero transition-all across src/app and src/components
const uiDirs = [
  path.join(process.cwd(), 'src', 'app'),
  path.join(process.cwd(), 'src', 'components'),
];
for (const d of uiDirs) {
  for (const f of walkUiFiles(d)) {
    const content = fs.readFileSync(f, 'utf8');
    if (/\btransition-all\b/.test(content)) {
      console.error(`[FAIL] Forbidden transition-all utility found in ${f}`);
      failures++;
    }
  }
}

if (failures > 0) {
  console.error(`[FAIL] i18n & Design Gate failed with ${failures} violation(s).`);
  process.exit(1);
}

console.log(
  `[PASS] Full-Site i18n Parity (${EXPECTED_LOCALES.length} locales x ${enMap.size} keys), 9/9 UI bindings, and zero transition-all verified.`
);

