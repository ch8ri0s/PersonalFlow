// SPDX-License-Identifier: EUPL-1.2
/**
 * Invariant: the threshold comparison is INCLUSIVE — pairs whose
 * similarity score equals the threshold cluster together (score >= threshold,
 * not score > threshold). Exact-match pairs (similarity 1.0) always cluster
 * at any threshold <= 1.0.
 *
 * Locks in MatchingService's `score >= threshold` rule (not `>`).
 */

import type { DedupScenario } from '../types';
import { createContact } from '../helpers';

export const scenario: DedupScenario = {
  id: 'threshold-inclusive',
  description:
    'Pairs at or above the configured threshold cluster (score >= threshold, inclusive)',
  invariant: 'threshold-inclusive',
  entityType: 'Contact',
  threshold: 1.0, // strictest possible — only exact-similarity pairs cluster
  input: [
    // Identical pair — similarity 1.0, equals threshold → must cluster
    createContact('c-thresh-exact-1', {
      properties: {
        email: 'exact@example.com',
        first_name: 'Exact',
        last_name: 'Match',
      },
    }),
    createContact('c-thresh-exact-2', {
      properties: {
        email: 'exact@example.com',
        first_name: 'Exact',
        last_name: 'Match',
      },
    }),
    // Near-but-not-identical pair — similarity < 1.0, below threshold → must NOT cluster
    createContact('c-thresh-near-1', {
      properties: {
        email: 'near1@example.com',
        first_name: 'Near',
        last_name: 'Miss',
      },
    }),
    createContact('c-thresh-near-2', {
      properties: {
        email: 'near2@example.com',
        first_name: 'Near',
        last_name: 'Miss',
      },
    }),
  ],
  expected: {
    clusters: [['c-thresh-exact-1', 'c-thresh-exact-2']],
    pairs: [
      { a: 'c-thresh-exact-1', b: 'c-thresh-exact-2', sameCluster: true },
      { a: 'c-thresh-near-1', b: 'c-thresh-near-2', sameCluster: false },
    ],
  },
};
