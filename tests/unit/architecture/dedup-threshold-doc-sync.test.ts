// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-41: the trust map in `CLAUDE.md` and the KG guide in
 * `src/services/kg/CLAUDE.md` state the dedup thresholds inline
 * (auto-merge / review / no-match). Agents read those numbers as the truth,
 * so they must match `DEFAULT_DEDUP_CONFIG.thresholds`. When a threshold
 * changes, this test fails until both guides are updated with it.
 */
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { DEFAULT_DEDUP_CONFIG } from '../../../src/services/kg/workflows/deduplication/config/defaults';

// `require()` keeps the real node:fs (the unit setup mocks `fs`); the cast is
// load-bearing because `require` is typed `any` here (see
// command-palette-stays-bm25.test.ts).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

const REPO_ROOT = join(__dirname, '../../..');

/** The single line of a guide that carries the dedup threshold bullet. */
function thresholdLine(relativePath: string): string {
  const text = fs.readFileSync(join(REPO_ROOT, relativePath), 'utf8');
  const lines = text.split('\n').filter((l) => /\*\*Dedup thresholds/.test(l));
  expect(lines, `${relativePath} has one dedup-threshold bullet`).toHaveLength(
    1
  );
  return lines[0];
}

/** Reads `<label> \`0.NN\`` from a guide line; undefined when absent. */
function statedValue(line: string, label: string): number | undefined {
  const match = new RegExp(`${label} \`(\\d+(?:\\.\\d+)?)\``).exec(line);
  return match ? Number(match[1]) : undefined;
}

describe('DW-41: inline dedup thresholds in the guides match DEFAULT_DEDUP_CONFIG', () => {
  const { autoMerge, reviewThreshold, noMatch } =
    DEFAULT_DEDUP_CONFIG.thresholds;

  it('CLAUDE.md states the auto-merge and review thresholds from config/defaults.ts', () => {
    const line = thresholdLine('CLAUDE.md');
    expect(line).toContain('config/defaults.ts');
    expect(statedValue(line, 'auto-merge')).toBe(autoMerge);
    expect(statedValue(line, 'review')).toBe(reviewThreshold);
  });

  it('src/services/kg/CLAUDE.md states the auto-merge, review and no-match thresholds from config/defaults.ts', () => {
    const line = thresholdLine('src/services/kg/CLAUDE.md');
    expect(line).toContain('config/defaults.ts');
    expect(statedValue(line, 'auto-merge')).toBe(autoMerge);
    expect(statedValue(line, 'review')).toBe(reviewThreshold);
    expect(statedValue(line, 'no-match')).toBe(noMatch);
  });
});
