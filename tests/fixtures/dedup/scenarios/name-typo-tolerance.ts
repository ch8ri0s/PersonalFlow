// SPDX-License-Identifier: EUPL-1.2
/**
 * Invariant: name comparison tolerates single-character typos via
 * Jaro-Winkler similarity. "Federer" vs "Fedrer" (one missing letter)
 * scores high enough to cluster when other fields also match.
 *
 * Locks in the fuzzy-name-matching behavior. The exact JW threshold isn't
 * asserted; only that small typo + shared blocking key (email domain)
 * clusters the pair under default config.
 */

import type { DedupScenario } from '../types';
import { createContact } from '../helpers';

export const scenario: DedupScenario = {
  id: 'name-typo-tolerance',
  description:
    'Single-letter name typos cluster when blocking keys (email domain) also match — Jaro-Winkler fuzzy match',
  invariant: 'name-typo-tolerance',
  entityType: 'Contact',
  input: [
    createContact('c-typo-correct', {
      properties: {
        email: 'roger@tennis.com',
        first_name: 'Roger',
        last_name: 'Federer',
      },
    }),
    createContact('c-typo-mistyped', {
      properties: {
        email: 'roger@tennis.com', // same email → cluster on exact email match
        first_name: 'Roger',
        last_name: 'Fedrer', // single-letter typo
      },
    }),
  ],
  expected: {
    clusters: [['c-typo-correct', 'c-typo-mistyped']],
    pairs: [{ a: 'c-typo-correct', b: 'c-typo-mistyped', sameCluster: true }],
  },
};
