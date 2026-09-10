// SPDX-License-Identifier: EUPL-1.2
/**
 * Scenario fixture schema for deduplication tests.
 *
 * Each scenario describes a behavioral invariant that the deduplication
 * pipeline must hold, exercised end-to-end through
 * `DeduplicationService.findAllDuplicates`. See ADR-009 for the rule that
 * makes the facade the canonical test surface.
 *
 * @module tests/fixtures/dedup
 * @see /docs/architecture-decisions/ADR-009-deduplication-test-surface.md
 */

import type { Entity, EntityType } from '../../../src/types/kg';
import type { DeduplicationServiceConfig } from '../../../src/services/kg/workflows/deduplication/DeduplicationService';

/**
 * Names of the behavioral invariants pinned by the scenario suite.
 * Adding a new invariant requires both updating this union AND
 * authoring a matching scenario file under `scenarios/`.
 *
 * The initial set covers fuzzy/phonetic matching and threshold semantics.
 * Additional invariants (exact-match-short-circuit, blocking-skip-empty,
 * union-find-transitive) are intentionally NOT yet expressed as scenarios
 * — they require more careful construction against the actual scoring
 * algorithm and will land in follow-up PRs.
 */
export type DedupInvariant =
  | 'threshold-inclusive'
  | 'name-typo-tolerance'
  | 'phonetic-match'
  | 'phonetic-code-tier-bands';

/**
 * A single deduplication behavioral scenario.
 *
 * The driver test feeds `input` into `findAllDuplicates(entities, entityType, threshold)`
 * with optional `config` override and asserts the pipeline output against `expected`.
 */
export interface DedupScenario {
  /** Stable id, used as test name and snapshot key. Must be unique across scenarios. */
  id: string;

  /** One-sentence description of what behavior this scenario locks in. */
  description: string;

  /** Which load-bearing invariant this scenario enforces. */
  invariant: DedupInvariant;

  /** Entity type fed to the pipeline. */
  entityType: EntityType;

  /** Raw entities — passed verbatim to `findAllDuplicates`. */
  input: Entity[];

  /** Optional config overrides; otherwise service defaults apply. */
  config?: Partial<DeduplicationServiceConfig>;

  /** Optional threshold override forwarded to `findAllDuplicates`. */
  threshold?: number;

  /** Assertions on the pipeline output. */
  expected: {
    /**
     * Expected clusters expressed as arrays of entity IDs.
     * Comparison is set-equality (order-independent within and across clusters);
     * singleton clusters are NOT included — only multi-entity clusters count.
     */
    clusters: string[][];

    /**
     * Optional per-pair assertion. Lets a scenario lock in "these two entities
     * MUST end up in the same cluster" (or MUST NOT) without enumerating the
     * full cluster shape.
     */
    pairs?: Array<{
      a: string;
      b: string;
      sameCluster: boolean;
    }>;
  };
}
