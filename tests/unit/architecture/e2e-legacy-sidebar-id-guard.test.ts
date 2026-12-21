// SPDX-License-Identifier: EUPL-1.2
/**
 * E2E legacy sidebar id guard (Story 87.2, AR18, UX-DR201/202)
 *
 * The sidebar root is `data-testid="sidebar"` with its state in `data-state`,
 * and nav links are `sidebar-nav-link-<route>` in every state. The old
 * state-dependent ids (`sidebar-collapsed`, `sidebar-expanded`,
 * `graph-sidebar-collapsed`, `graph-sidebar-expanded`,
 * `graph-sidebar-settings` (Story 87.10) and the
 * `sidebar-{collapsed|expanded}-content-nav-link-*` links) survive one
 * release only as hidden inert children and disappear in Epic 88 — so e2e
 * code that targets them breaks with the rail rebuild (87.3) and the hover
 * states (87.6).
 *
 * This guard walks `tests/e2e/**` (same walk shape as
 * `test-collection-guard.test.ts`) and fails naming file:line on any text
 * file that mentions one of those ids.
 *
 * If this test fails: target `[data-testid="sidebar"]` /
 * `sidebar-nav-link-<route>` and read the state from `data-state` — see
 * `tests/e2e/pages/SidebarPage.ts`.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads the real tree
vi.unmock('fs');

import { readdirSync, lstatSync, readFileSync } from 'fs';
import { join, relative, extname } from 'path';

const REPO_ROOT = join(__dirname, '../../..');
const E2E_ROOT = join(REPO_ROOT, 'tests/e2e');

/**
 * The legacy ids: `sidebar-(collapsed|expanded)` also matches the graph ones;
 * `graph-sidebar-settings` is the Graph-mode footer Settings alias (87.10).
 */
const LEGACY_SIDEBAR_ID_RE =
  /(?:graph-)?sidebar-(?:collapsed|expanded)|graph-sidebar-settings/;

/** Text files worth scanning; binaries (screenshot baselines) are skipped. */
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.yaml',
  '.yml',
  '.md',
]);

/** Directory names never scanned, wherever they appear. */
const SKIPPED_DIR_NAMES = new Set(['node_modules', 'dist', 'coverage']);

/** Return `file:line` for every line of `text` that names a legacy id. */
function findLegacySidebarIds(text: string, file: string): string[] {
  return text
    .split('\n')
    .flatMap((line, index) =>
      LEGACY_SIDEBAR_ID_RE.test(line) ? [`${file}:${index + 1}`] : []
    );
}

/** Recursively collect repo-relative paths of scannable files. */
function findTextFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = lstatSync(fullPath);
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) {
      if (entry.startsWith('.')) continue;
      if (SKIPPED_DIR_NAMES.has(entry)) continue;
      results.push(...findTextFiles(fullPath));
    } else if (TEXT_EXTENSIONS.has(extname(entry))) {
      results.push(relative(REPO_ROOT, fullPath).split('\\').join('/'));
    }
  }
  return results;
}

describe('E2E legacy sidebar id guard (Story 87.2)', () => {
  const files = findTextFiles(E2E_ROOT);

  it('sanity: the walker sees the sidebar page object', () => {
    expect(files).toContain('tests/e2e/pages/SidebarPage.ts');
    expect(files).toContain('tests/e2e/fixtures/electron-app.fixture.ts');
  });

  it('fires on every legacy id form, naming file:line', () => {
    const fixture = [
      'const ok = page.locator(\'[data-testid="sidebar"]\');',
      'const a = page.locator(\'[data-testid="sidebar-collapsed"]\');',
      'const b = \'[data-testid="sidebar-expanded"]\';',
      "const c = 'graph-sidebar-collapsed';",
      "const d = 'graph-sidebar-expanded';",
      "const e = 'sidebar-expanded-content-nav-link-contacts';",
      "const f = 'sidebar-nav-link-contacts';",
      "const g = 'graph-sidebar-settings';",
    ].join('\n');

    expect(findLegacySidebarIds(fixture, 'tests/e2e/fake.spec.ts')).toEqual([
      'tests/e2e/fake.spec.ts:2',
      'tests/e2e/fake.spec.ts:3',
      'tests/e2e/fake.spec.ts:4',
      'tests/e2e/fake.spec.ts:5',
      'tests/e2e/fake.spec.ts:6',
      'tests/e2e/fake.spec.ts:8',
    ]);
  });

  it('does not fire on the stable ids or the non-replaced ones', () => {
    const fixture = [
      '[data-testid="sidebar"][data-state="pinned"]',
      'sidebar-nav-link-recheck-queue',
      'sidebar-toggle-btn',
      'graph-sidebar-viewmode-tagLinked',
      'graph-sidebar-stat-links-value',
      'sidebar-nav-link-settings',
    ].join('\n');

    expect(findLegacySidebarIds(fixture, 'x.ts')).toEqual([]);
  });

  it('no e2e file targets a legacy sidebar id', () => {
    const offenders = files.flatMap((rel) =>
      findLegacySidebarIds(readFileSync(join(REPO_ROOT, rel), 'utf8'), rel)
    );
    expect(
      offenders,
      `These e2e lines target a legacy, state-dependent sidebar id (removed ` +
        `in Epic 88):\n  ${offenders.join('\n  ')}\n` +
        `Use [data-testid="sidebar"] with data-state, or ` +
        `sidebar-nav-link-<route> (tests/e2e/pages/SidebarPage.ts).`
    ).toEqual([]);
  });
});
