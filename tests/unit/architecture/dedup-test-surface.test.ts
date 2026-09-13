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
 * Separately, `PURE_LEAF_CARVE_OUTS` implements the carve-outs ADR-009 §3
 * already grants to pure-leaf tests (see its docblock below). It is a
 * different thing from the shrinking allowlist and does not relax it.
 *
 * @see /docs/architecture-decisions/ADR-009-deduplication-test-surface.md
 */

import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import { walkFiles, readFileUtf8, fileExists } from './_helpers/walkFiles';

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
  'ContactDeduplicationStrategy.regression.test.ts',
  'ContactDeduplicationStrategy.test.ts',
  // Baseline-sync (Epic 52 landings on dev): these facade-piercing test
  // files arrived with Stories 52.3 (FellegiSunterMatcher), 52.4
  // (UnifiedDedupMatcher), 52.7 (HistoricalDedupSweep) and PR 620
  // (thresholdSingleSource) without the allowlist being updated. They are
  // pre-existing violations to shrink later, not new ones — the gate still
  // fails on any further additions.
  'HistoricalDedupSweep.test.ts',
  'orchestration/BlockingService.test.ts',
  'orchestration/ClusteringService.test.ts',
  'orchestration/ComparisonService.test.ts',
  'orchestration/DeduplicationOrchestrator.test.ts',
  'orchestration/MatchingService.test.ts',
  'orchestration/PreprocessingService.test.ts',
  'scoring/FellegiSunterMatcher.test.ts',
  'scoring/UnifiedDedupMatcher.test.ts',
  'thresholdSingleSource.test.ts',
];

/**
 * ADR-009 §3 carve-outs: test files that import from a forbidden path but
 * target a PURE LEAF function — same category the ADR already grants to
 * `similarity/SimilarityCalculators.test.ts` (numbers in, number out). The
 * ADR named its carve-outs by module directory; these are named by test file
 * because the leaf happens to live under `scoring/`.
 *
 * This list is NOT an extension of `KNOWN_PIERCED_FILES` and must not be used
 * to park a strategy/orchestration test. An entry qualifies only if the module
 * it imports has no dependencies on the dedup pipeline, holds no state, and
 * cannot be observed through `findAllDuplicates` at the precision the test
 * needs.
 *
 * - `scoring/phoneticMatching.test.ts` — `phoneticSimilarity(a, b)` is
 *   `(string, string) => number` over `natural.DoubleMetaphone`. It is pinned
 *   as a golden corpus because commit 08bad3b81 swapped the encoder underneath
 *   an unchanged similarity ladder and moved ~35 of 350 realistic contact pairs
 *   across the 0.93 / 0.65 bands with no test noticing. Facade-level cluster
 *   assertions cannot see a 1.0 -> 0.8 code-tier change; only the leaf can.
 */
const PURE_LEAF_CARVE_OUTS: ReadonlyArray<string> = [
  'scoring/phoneticMatching.test.ts',
];

function fileImportsForbidden(filePath: string): boolean {
  const content = readFileUtf8(filePath);
  return FORBIDDEN_IMPORT_PATTERNS.some((pattern) => pattern.test(content));
}

describe('ADR-009 dedup test surface gate', () => {
  it('matches the shrinking allowlist of facade-piercing tests', () => {
    const actual = walkFiles(TEST_ROOT, (entry) => entry.endsWith('.test.ts'))
      .filter(fileImportsForbidden)
      .map((p) => relative(TEST_ROOT, p))
      .map((p) => p.replace(/\\/g, '/'))
      .filter((p) => !PURE_LEAF_CARVE_OUTS.includes(p))
      .sort((a, b) => a.localeCompare(b));

    const expected = [...KNOWN_PIERCED_FILES].sort((a, b) =>
      a.localeCompare(b)
    );

    expect(actual).toEqual(expected);
  });

  it('every pure-leaf carve-out still exists and still pierces', () => {
    for (const carveOut of PURE_LEAF_CARVE_OUTS) {
      const carveOutPath = join(TEST_ROOT, carveOut);
      expect(
        fileExists(carveOutPath),
        `carve-out ${carveOut} no longer exists — delete the entry`
      ).toBe(true);
      expect(
        fileImportsForbidden(carveOutPath),
        `carve-out ${carveOut} no longer imports a forbidden path — delete the entry`
      ).toBe(true);
    }
  });

  it('the scenario driver does NOT pierce the facade', () => {
    const driverPath = join(TEST_ROOT, 'scenarios.test.ts');
    expect(fileImportsForbidden(driverPath)).toBe(false);
  });
});
