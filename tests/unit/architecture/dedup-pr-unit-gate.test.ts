// SPDX-License-Identifier: EUPL-1.2
/**
 * L2 maintainability gate: scoring / config / golden-record unit suites must
 * remain on the PR path (`test:ci:unit` includes tests/unit/**).
 *
 * Full SQLite dedup pipelines live under tests/integration/** and are now
 * exercised on PRs via the blocking `Integration (related)` job when the
 * static graph links them to changed source (QA-01). This gate only asserts
 * the pure unit surface cannot silently disappear.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — global setup mocks it; this gate reads real suite files.
vi.unmock('fs');

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const REPO_ROOT = process.cwd();
const DEDUP_UNIT = join(
  REPO_ROOT,
  'tests',
  'unit',
  'services',
  'kg',
  'workflows',
  'deduplication'
);

/** Files that must stay in the PR unit gate for dedup correctness. */
const REQUIRED_PR_UNIT_SUITES: ReadonlyArray<{
  relativePath: string;
  mustMatch: RegExp;
}> = [
  {
    relativePath: 'config/DeduplicationConfig.test.ts',
    mustMatch: /DEFAULT_DEDUP_CONFIG|thresholds/,
  },
  {
    relativePath: 'ContactDeduplicationStrategy.test.ts',
    mustMatch: /calculateSimilarity|normalizeEntity/,
  },
  {
    relativePath: 'merge/GoldenRecordBuilder.test.ts',
    mustMatch: /GoldenRecordBuilder|build\(/,
  },
  {
    relativePath: 'thresholdSingleSource.test.ts',
    mustMatch: /reviewThreshold|0\.65/,
  },
];

describe('dedup PR unit gate (L2)', () => {
  it('keeps scoring/config/golden-record suites on the PR unit path', () => {
    const missing: string[] = [];
    const hollow: string[] = [];

    for (const suite of REQUIRED_PR_UNIT_SUITES) {
      const absolute = join(DEDUP_UNIT, suite.relativePath);
      if (!existsSync(absolute)) {
        missing.push(suite.relativePath);
        continue;
      }
      const body = readFileSync(absolute, 'utf-8');
      if (!suite.mustMatch.test(body)) {
        hollow.push(suite.relativePath);
      }
    }

    expect(
      missing,
      `Missing required dedup unit suites (must stay under tests/unit for test:ci:unit):\n  ${missing.join('\n  ')}`
    ).toEqual([]);
    expect(
      hollow,
      `Dedup unit suites present but missing expected coverage markers:\n  ${hollow.join('\n  ')}`
    ).toEqual([]);
  });
});
