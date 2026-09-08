// SPDX-License-Identifier: EUPL-1.2
/**
 * QA-02 — Mutation gate must enforce on PRs (Phase 1 modernization).
 *
 * mutation-diff.cjs already supports MUTATION_ENFORCE=1. This gate locks the
 * CI workflow to set that flag so weak tests on allowlisted hot paths cannot
 * merge silently.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

const REPO_ROOT = process.cwd();
const WORKFLOW = join(
  REPO_ROOT,
  '.github',
  'workflows',
  'optimized-unified-ci-cd.yml'
);

describe('mutation CI gate (QA-02)', () => {
  it('workflow enables MUTATION_ENFORCE on the mutation-gate job', () => {
    expect(existsSync(WORKFLOW)).toBe(true);
    const yml = readFileSync(WORKFLOW, 'utf-8');
    const jobStart = yml.indexOf('mutation-gate:');
    expect(jobStart).toBeGreaterThanOrEqual(0);

    const rest = yml.slice(jobStart);
    const nextJob = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
    const job = nextJob === -1 ? rest : rest.slice(0, nextJob);

    expect(
      job,
      'MUTATION_ENFORCE must be set as an active env value, not only a comment'
    ).toMatch(/\n\s+MUTATION_ENFORCE:\s*['"]?1['"]?\s*\n/);
    expect(job).not.toMatch(/Mutation gate \(observe\)/);
    expect(job).toMatch(/npm run mutation:diff/);
  });
});
