// SPDX-License-Identifier: EUPL-1.2
/**
 * Helpers for the dedup scenario fixture format.
 *
 * Re-exports the existing `createContact` / `createCompany` from the
 * orchestrator fixtures so scenarios share one source of entity-construction
 * truth, and adds the cluster-equality assertion used by the driver.
 *
 * @module tests/fixtures/dedup/helpers
 */

import type { EntityCluster } from '../../../src/services/kg/workflows/deduplication/orchestration';
import type { Entity, EntityType } from '../../../src/types/kg';
import { expect } from 'vitest';
import type { DedupScenario } from './types';
import {
  createContact,
  createCompany,
} from '../deduplication-orchestrator-fixtures';

export { createContact, createCompany };

/**
 * Compact builder for the DedupScenario format. Lets each scenario file
 * declare just the unique parts (id, description, contacts by id, expected
 * output) and have the boilerplate (import shape, `input` array construction)
 * generated.
 *
 * Use a `Record<entityId, properties>` shape for `contacts` so each
 * scenario reads as a labelled bag of inputs rather than a positional array
 * of `createContact(...)` calls.
 */
export function defineScenario(spec: {
  id: string;
  description: string;
  invariant: DedupScenario['invariant'];
  /** Contacts keyed by entity id. Defaults to entityType 'Contact'. */
  contacts: Record<string, Entity['properties']>;
  entityType?: EntityType;
  threshold?: number;
  config?: DedupScenario['config'];
  expected: DedupScenario['expected'];
}): DedupScenario {
  const factory =
    (spec.entityType ?? 'Contact') === 'Company'
      ? createCompany
      : createContact;

  const input: Entity[] = Object.entries(spec.contacts).map(([id, props]) =>
    factory(id, { properties: props })
  );

  return {
    id: spec.id,
    description: spec.description,
    invariant: spec.invariant,
    entityType: spec.entityType ?? 'Contact',
    threshold: spec.threshold,
    config: spec.config,
    input,
    expected: spec.expected,
  };
}

/**
 * Assert two cluster lists are set-equal: same number of clusters, each
 * cluster has the same entity-id set as some cluster in the other list.
 * Order does NOT matter — within clusters OR across clusters. Singleton
 * clusters in `actual` are filtered out before comparison (the pipeline
 * emits them; scenario `expected.clusters` lists only multi-entity ones).
 */
export function expectClusterEquality(
  actual: ReadonlyArray<EntityCluster>,
  expectedClusters: ReadonlyArray<ReadonlyArray<string>>
): void {
  const byString = (a: string, b: string): number => a.localeCompare(b);

  const actualNormalized = actual
    .map((cluster) => [...cluster.entityIds].sort(byString))
    .filter((ids) => ids.length > 1)
    .map((ids) => ids.join('|'))
    .sort(byString);

  const expectedNormalized = expectedClusters
    .map((ids) => [...ids].sort(byString).join('|'))
    .sort(byString);

  expect(actualNormalized).toEqual(expectedNormalized);
}

/**
 * Assert that two entity IDs end up in the same cluster (or do not).
 * Singleton clusters count as "not in a cluster together"; both entities
 * must be present in the same multi-entity cluster for `sameCluster: true`.
 */
export function expectPairCluster(
  actual: ReadonlyArray<EntityCluster>,
  a: string,
  b: string,
  sameCluster: boolean
): void {
  const containingA = actual.find(
    (cluster) => cluster.entityIds.includes(a) && cluster.entityIds.length > 1
  );
  const containingB = actual.find(
    (cluster) => cluster.entityIds.includes(b) && cluster.entityIds.length > 1
  );

  if (sameCluster) {
    expect(
      containingA,
      `entity ${a} not in any multi-entity cluster`
    ).toBeDefined();
    expect(containingA?.entityIds).toContain(b);
  } else {
    const together =
      containingA !== undefined &&
      containingB !== undefined &&
      containingA === containingB;
    expect(together).toBe(false);
  }
}
