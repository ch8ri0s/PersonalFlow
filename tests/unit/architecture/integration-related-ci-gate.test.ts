// SPDX-License-Identifier: EUPL-1.2
/**
 * QA-01 — Related integration CI must block PRs (Phase 1 modernization).
 *
 * Historically the job swallowed failures with `exit 0` (observe-only), so a
 * broken SQLite dedup/merge path could still merge. This gate locks the
 * workflow contract: related node-db tests failing MUST fail the job.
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

const REQUIRED_DEDUP_INTEGRATION_SUITES = [
  'tests/integration/deduplication-merge.integration.test.ts',
  'tests/integration/deduplication-tristate-flow.test.ts',
  'tests/integration/services/kg/workflows/deduplication/DeduplicationPipeline.integration.test.ts',
  'tests/integration/services/kg/workflows/deduplication/DeduplicationOrchestrator.integration.test.ts',
] as const;

describe('related integration CI gate (QA-01)', () => {
  it('workflow file exists', () => {
    expect(existsSync(WORKFLOW)).toBe(true);
  });

  it('integration-related job no longer swallows failures with exit 0', () => {
    const yml = readFileSync(WORKFLOW, 'utf-8');
    const jobStart = yml.indexOf('integration-related:');
    expect(jobStart).toBeGreaterThanOrEqual(0);

    // Slice until the next top-level job (2-space indent + name + colon at bol)
    const rest = yml.slice(jobStart);
    const nextJob = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
    const job = nextJob === -1 ? rest : rest.slice(0, nextJob);

    expect(
      job,
      'integration-related must not use observe-phase exit 0 after vitest failure'
    ).not.toMatch(/exit 0/);

    expect(
      job,
      'job name should drop the observe label once it is blocking'
    ).not.toMatch(/Integration \(related, observe\)/);

    expect(job).toMatch(/vitest related/);
    expect(job).toMatch(/--project node-db\b/);
  });

  // PR #966 — the real-SQLite consent proofs (DW-164/DW-169) live in
  // node-db-isolated only, so the related job must run that project too.
  it('runs the node-db-isolated project, which holds consent-revoke-gate.test.ts', () => {
    const yml = readFileSync(WORKFLOW, 'utf-8');
    const jobStart = yml.indexOf('integration-related:');
    const rest = yml.slice(jobStart);
    const nextJob = rest.search(/\n  [a-zA-Z0-9_-]+:\n/);
    const job = nextJob === -1 ? rest : rest.slice(0, nextJob);
    expect(job).toMatch(
      /vitest related[^\n]*--project node-db --project node-db-isolated/
    );

    const config = readFileSync(join(REPO_ROOT, 'vitest.config.ts'), 'utf-8');
    const isolated = config.slice(config.indexOf("name: 'node-db-isolated'"));
    expect(isolated).toContain(
      'tests/integration/plugins/consent-revoke-gate.test.ts'
    );
  });

  it('keeps the critical dedup/merge SQLite integration suites on disk', () => {
    const missing = REQUIRED_DEDUP_INTEGRATION_SUITES.filter(
      (rel) => !existsSync(join(REPO_ROOT, rel))
    );
    expect(
      missing,
      `Missing dedup/merge integration suites:\n  ${missing.join('\n  ')}`
    ).toEqual([]);
  });
});
