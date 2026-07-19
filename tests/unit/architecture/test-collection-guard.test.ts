// SPDX-License-Identifier: EUPL-1.2
/**
 * Test Collection Guard (#592)
 *
 * Vitest only collects test files matched by the project include globs in
 * vitest.config.ts. Files that LOOK like tests but sit outside those globs
 * are silently never run — that is how a dead suite under tests/services/
 * (importing a nonexistent module) went unnoticed, along with broken tests
 * in tests/security/, tests/performance/*.test.ts and tests/unit/
 * subdirectories missing from the project include lists.
 *
 * This guard walks the repo and asserts every *.test.* / *.spec.* file is
 * actually collected by a runner:
 *   - vitest  → include globs of the node / node-db / happy-dom projects
 *               (vitest.config.ts)
 *   - playwright → tests/e2e + tests/e2e-extension, testMatch
 *               /\.(spec|smoke)\.ts$/ (playwright.config.ts)
 *
 * If this test fails: either move the new file into a collected location,
 * or — when a genuinely new test root is introduced — update BOTH
 * vitest.config.ts and the lists below in the same commit.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads the real tree
vi.unmock('fs');

import { readdirSync, lstatSync } from 'fs';
import { join, relative } from 'path';

const REPO_ROOT = join(__dirname, '../../..');

/** Anything that looks like a test file, in any runner's convention. */
const TEST_FILE_RE = /\.(test|spec)\.(js|jsx|ts|tsx|mjs|cjs|mts|cts)$/;

/** Directory names never scanned, wherever they appear. */
const SKIPPED_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  'dist-electron',
  'coverage',
  'build',
  'release',
  'out',
]);

/** Repo-relative directories never scanned (runner artifacts). */
const SKIPPED_DIR_PATHS = new Set(['tests/e2e-results', 'tests/e2e-reports']);

// ── Collected locations, mirroring vitest.config.ts project includes ────────

/** node project: tests/unit/<dir>/**\/*.{test,spec}.{js,ts} */
const NODE_UNIT_DIRS = [
  'services',
  'utils',
  'repositories',
  'database',
  'security',
  'validation',
  'shared',
  'helpers',
  'config',
  'handlers',
  'ipc',
  'electron',
  'contracts',
  'preload',
  'oauth',
  'connectors',
  'core',
  'plugins',
  'mcp',
  'cli',
  'architecture',
  'legacy',
  'eval',
  'extension',
];

/** happy-dom project: tests/unit/<dir>/**\/*.{test,spec}.{js,ts,jsx,tsx} */
const HAPPY_DOM_UNIT_DIRS = [
  'components',
  'pages',
  'renderer',
  'hooks',
  'stores',
];

/** node project: individual files listed by exact path. */
const NODE_EXACT_FILES = new Set([
  'tests/unit/contactRanking.test.ts',
  'tests/unit/emailParser.test.ts',
  'tests/unit/esModuleTest.test.ts',
]);

/** Playwright-owned roots (own runner — playwright.config.ts testDir). */
const PLAYWRIGHT_ROOTS = ['tests/e2e/', 'tests/e2e-extension/'];

/** Playwright testMatch: /.*\.(spec|smoke)\.ts/ (+ testIgnore **\/_legacy/**). */
const PLAYWRIGHT_FILE_RE = /\.(spec|smoke)\.ts$/;

/**
 * Known pre-existing Playwright orphans (named *.test.ts, so playwright's
 * testMatch skips them). The single #592 baseline entry
 * (tests/e2e/graph-visual-e2e.electron.test.ts) was resolved by renaming
 * it to graph-visual-e2e.electron.spec.ts with an opt-in gate
 * (PF_E2E_GRAPH_VISUAL=1) + @visual @slow tags. This set MUST stay empty —
 * name new e2e files *.spec.ts (or *.smoke.ts) from the start.
 */
const KNOWN_PLAYWRIGHT_ORPHANS = new Set<string>([]);

const JS_TS = /\.(test|spec)\.(js|ts)$/;
const JS_TS_JSX_TSX = /\.(test|spec)\.(js|ts|jsx|tsx)$/;

/** node-db project — integration (js/ts) + happy-dom (jsx/tsx, minus graph/). */
function isCollectedIntegration(rel: string): boolean {
  if (JS_TS.test(rel)) return true;
  if (/\.(test|spec)\.(jsx|tsx)$/.test(rel)) {
    return !rel.startsWith('tests/integration/graph/');
  }
  return false;
}

/** Is this repo-relative path collected by one of the vitest projects? */
function isCollectedByVitest(rel: string): boolean {
  if (NODE_EXACT_FILES.has(rel)) return true;

  // node project — backend unit dirs (js/ts only)
  for (const dir of NODE_UNIT_DIRS) {
    if (rel.startsWith(`tests/unit/${dir}/`)) return JS_TS.test(rel);
  }
  // happy-dom project — frontend unit dirs (js/ts/jsx/tsx)
  for (const dir of HAPPY_DOM_UNIT_DIRS) {
    if (rel.startsWith(`tests/unit/${dir}/`)) return JS_TS_JSX_TSX.test(rel);
  }
  // node project — builders / factories helper suites (js/ts)
  if (rel.startsWith('tests/builders/') || rel.startsWith('tests/factories/')) {
    return JS_TS.test(rel);
  }
  // node-db project — integration (js/ts) + happy-dom (jsx/tsx, minus graph/)
  if (rel.startsWith('tests/integration/')) return isCollectedIntegration(rel);
  // performance suites use the .perf.test.* suffix — .{js,ts} run in the
  // node-db project, .{jsx,tsx} (React hook/component perf) run in the
  // happy-dom project (see vitest.config.ts).
  if (rel.startsWith('tests/performance/')) {
    return /\.perf\.test\.(js|ts|jsx|tsx)$/.test(rel);
  }
  // node project — src/services, src/utils (js/ts)
  if (rel.startsWith('src/services/') || rel.startsWith('src/utils/')) {
    return JS_TS.test(rel);
  }
  // happy-dom project — src/renderer (js/ts/jsx/tsx)
  if (rel.startsWith('src/renderer/')) return JS_TS_JSX_TSX.test(rel);

  return false;
}

/** Recursively collect repo-relative paths of test-looking files. */
function findTestLikeFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const rel = relative(REPO_ROOT, fullPath).split('\\').join('/');
    const stat = lstatSync(fullPath);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      if (entry.startsWith('.')) continue; // .git, .claude, .scratch, ...
      if (SKIPPED_DIR_NAMES.has(entry)) continue;
      if (SKIPPED_DIR_PATHS.has(rel)) continue;
      results.push(...findTestLikeFiles(fullPath));
    } else if (TEST_FILE_RE.test(entry)) {
      results.push(rel);
    }
  }
  return results;
}

describe('Test Collection Guard (#592)', () => {
  const allTestFiles = findTestLikeFiles(REPO_ROOT);

  it('sanity: the walker sees this guard test itself', () => {
    expect(allTestFiles).toContain(
      'tests/unit/architecture/test-collection-guard.test.ts'
    );
  });

  it('every vitest-style test file is inside a collected include glob', () => {
    const orphans = allTestFiles.filter(
      (rel) =>
        !PLAYWRIGHT_ROOTS.some((root) => rel.startsWith(root)) &&
        !isCollectedByVitest(rel)
    );
    expect(
      orphans,
      `These test files are NOT matched by any vitest project include in ` +
        `vitest.config.ts and would silently never run:\n  ${orphans.join('\n  ')}\n` +
        `Move them into a collected location (see include lists in this guard), ` +
        `or update vitest.config.ts AND this guard together.`
    ).toEqual([]);
  });

  it('every playwright-owned test file matches playwright testMatch', () => {
    const orphans = allTestFiles.filter(
      (rel) =>
        PLAYWRIGHT_ROOTS.some((root) => rel.startsWith(root)) &&
        !PLAYWRIGHT_FILE_RE.test(rel) &&
        !rel.includes('/_legacy/') && // playwright testIgnore
        !KNOWN_PLAYWRIGHT_ORPHANS.has(rel)
    );
    expect(
      orphans,
      `These files live under a playwright testDir but do not match its ` +
        `testMatch (/\\.(spec|smoke)\\.ts$/), so no runner collects them:\n  ` +
        `${orphans.join('\n  ')}\nRename them to *.spec.ts (or *.smoke.ts).`
    ).toEqual([]);
  });

  it('known playwright orphan baseline has not silently shrunk', () => {
    // If the known orphan gets renamed/removed, delete it from
    // KNOWN_PLAYWRIGHT_ORPHANS so the baseline cannot mask new offenders.
    for (const rel of KNOWN_PLAYWRIGHT_ORPHANS) {
      expect(
        allTestFiles.includes(rel),
        `${rel} is listed in KNOWN_PLAYWRIGHT_ORPHANS but no longer exists — ` +
          `remove the stale baseline entry.`
      ).toBe(true);
    }
  });
});
