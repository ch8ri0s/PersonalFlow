// SPDX-License-Identifier: EUPL-1.2
/**
 * Scenario-driven deduplication test surface.
 *
 * This is the CANONICAL test surface for the deduplication pipeline: every
 * behavioral invariant is asserted end-to-end through
 * `DeduplicationService.findAllDuplicates` rather than by poking individual
 * strategies, orchestration stages, or scoring internals. See ADR-009.
 *
 * Adding new invariant coverage = adding one file under
 * `tests/fixtures/dedup/scenarios/` and registering it in `index.ts`.
 * No edits to this driver are needed.
 *
 * @see /docs/architecture-decisions/ADR-009-deduplication-test-surface.md
 * @see /tests/fixtures/dedup/scenarios/README.md
 */

import { describe, it, expect } from 'vitest';
import { DeduplicationService } from '../../../../../../src/services/kg/workflows/deduplication/DeduplicationService';
import { allScenarios } from '../../../../../fixtures/dedup/scenarios';
import {
  expectClusterEquality,
  expectPairCluster,
} from '../../../../../fixtures/dedup/helpers';

describe('DeduplicationService scenarios (ADR-009 facade test surface)', () => {
  it.each(allScenarios.map((s) => [s.id, s] as const))(
    '[%s]',
    async (_id, scenario) => {
      const service = new DeduplicationService({} as never, scenario.config);
      const result = await service.findAllDuplicates(
        scenario.input,
        scenario.entityType,
        scenario.threshold
      );

      expect(result.success, `pipeline failed: ${result.error}`).toBe(true);
      expect(result.data).toBeDefined();

      const clusters = result.data!.clusters;

      expectClusterEquality(clusters, scenario.expected.clusters);

      for (const pair of scenario.expected.pairs ?? []) {
        expectPairCluster(clusters, pair.a, pair.b, pair.sameCluster);
      }
    }
  );

  it('covers every documented invariant in the DedupInvariant union', () => {
    const declaredInvariants = new Set(allScenarios.map((s) => s.invariant));
    const expectedInvariants: ReadonlyArray<string> = [
      'threshold-inclusive',
      'name-typo-tolerance',
      'phonetic-match',
      'phonetic-code-tier-bands',
    ];
    for (const invariant of expectedInvariants) {
      expect(
        declaredInvariants.has(invariant as never),
        `invariant "${invariant}" must have a scenario`
      ).toBe(true);
    }
  });
});
