// SPDX-License-Identifier: EUPL-1.2
/**
 * Invariant: the threshold comparison is INCLUSIVE — pairs whose
 * similarity score equals the threshold cluster together (score >= threshold,
 * not score > threshold). Exact-match pairs (similarity 1.0) always cluster
 * at any threshold <= 1.0.
 *
 * Locks in MatchingService's `score >= threshold` rule (not `>`).
 */

import { defineScenario } from '../helpers';

export const scenario = defineScenario({
  id: 'threshold-inclusive',
  description:
    'Pairs at or above the configured threshold cluster (score >= threshold, inclusive)',
  invariant: 'threshold-inclusive',
  threshold: 1.0, // strictest possible — only exact-similarity pairs cluster
  contacts: {
    // Identical pair — similarity 1.0, equals threshold → must cluster
    'c-thresh-exact-1': {
      email: 'exact@example.com',
      first_name: 'Exact',
      last_name: 'Match',
    },
    'c-thresh-exact-2': {
      email: 'exact@example.com',
      first_name: 'Exact',
      last_name: 'Match',
    },
    // Near-but-not-identical pair — similarity < 1.0, below threshold → must NOT cluster
    'c-thresh-near-1': {
      email: 'near1@example.com',
      first_name: 'Near',
      last_name: 'Miss',
    },
    'c-thresh-near-2': {
      email: 'near2@example.com',
      first_name: 'Near',
      last_name: 'Miss',
    },
  },
  expected: {
    clusters: [['c-thresh-exact-1', 'c-thresh-exact-2']],
    pairs: [
      { a: 'c-thresh-exact-1', b: 'c-thresh-exact-2', sameCluster: true },
      { a: 'c-thresh-near-1', b: 'c-thresh-near-2', sameCluster: false },
    ],
  },
});
