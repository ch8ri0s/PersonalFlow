// SPDX-License-Identifier: EUPL-1.2
/**
 * ADR-009 enforcement gate: deduplication tests must drive the pipeline
 * through `DeduplicationService.findAllDuplicates`, not by importing
 * strategy classes, orchestration stages, or scoring internals.
 *
 * Pattern: shrinking allowlist. The `KNOWN_PIERCED_FILES` constant captures
 * the noncompliant files present when ADR-009 was adopted. The test asserts
 * that the SET of currently-pierced files exactly matches this list — no
 * additions (new violations fail immediately), no quiet removals
 * (deleting an offender requires updating the list).
 *
 * Each follow-up cleanup PR shrinks the list. When the list is empty, every
 * future violation fails the gate.
 *
 * @see /docs/architecture-decisions/ADR-009-deduplication-test-surface.md
 */

import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';

// Use CommonJS require() to bypass the global fs mock applied by
// tests/setup/vitest.setup.base.ts. The ESM `import { readdirSync } from 'fs'`
// returns a mocked module that yields no entries; require('fs') resolves to
// the real implementation. See MEMORY note `vitest-fs-mock-combined-runs`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
const { readdirSync, readFileSync, statSync } = fs;

const REPO_ROOT = process.cwd();
const TEST_ROOT = join(
  REPO_ROOT,
  'tests',
  'unit',
  'services',
  'kg',
  'workflows',
  'deduplication'
);

/**
 * Imports forbidden inside `tests/unit/services/kg/workflows/deduplication/`.
 * Match by substring on the import path.
 */
const FORBIDDEN_IMPORT_PATTERNS: ReadonlyArray<RegExp> = [
  /from ['"][^'"]*deduplication\/ContactDeduplicationStrategy/,
  /from ['"][^'"]*deduplication\/CompanyDeduplicationStrategy/,
  /from ['"][^'"]*deduplication\/orchestration(?:\/|['"])/,
  /from ['"][^'"]*deduplication\/scoring(?:\/|['"])/,
];

/**
 * Baseline of files known to pierce the facade at the time ADR-009 was
 * adopted. Paths are relative to TEST_ROOT, sorted alphabetically.
 *
 * **Shrink, never grow.** Removing an entry without making the file
 * compliant will fail the test. Adding a new noncompliant file will fail
 * the test. The end state is an empty array.
 */
const KNOWN_PIERCED_FILES: ReadonlyArray<string> = [
  'CompanyDeduplicationStrategy.scoring.test.ts',
  'CompanyDeduplicationStrategy.test.ts',
  'ContactDeduplicationStrategy.helper.test.ts',
  'ContactDeduplicationStrategy.test.ts',
  'blocking-key-debug.test.ts',
  'orchestration/BlockingService.test.ts',
  'orchestration/ClusteringService.test.ts',
  'orchestration/ComparisonService.test.ts',
  'orchestration/DeduplicationOrchestrator.test.ts',
  'orchestration/MatchingService.test.ts',
  'orchestration/PreprocessingService.test.ts',
  'pipeline-debug.test.ts',
  'scoring/CompositeScorer.test.ts',
];

function listTestFiles(dir: string, accumulator: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      listTestFiles(full, accumulator);
    } else if (entry.endsWith('.test.ts')) {
      accumulator.push(full);
    }
  }
  return accumulator;
}

function fileImportsForbidden(filePath: string): boolean {
  const content = readFileSync(filePath, 'utf-8');
  return FORBIDDEN_IMPORT_PATTERNS.some((pattern) => pattern.test(content));
}

describe('ADR-009 dedup test surface gate', () => {
  it('matches the shrinking allowlist of facade-piercing tests', () => {
    const actual = listTestFiles(TEST_ROOT)
      .filter(fileImportsForbidden)
      .map((p) => relative(TEST_ROOT, p))
      .map((p) => p.replace(/\\/g, '/'))
      .sort();

    const expected = [...KNOWN_PIERCED_FILES].sort();

    expect(actual).toEqual(expected);
  });

  it('the scenario driver does NOT pierce the facade', () => {
    const driverPath = join(TEST_ROOT, 'scenarios.test.ts');
    expect(fileImportsForbidden(driverPath)).toBe(false);
  });
});
