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

import { defineScenario } from '../helpers';

export const scenario = defineScenario({
  id: 'name-typo-tolerance',
  description:
    'Single-letter name typos cluster when blocking keys (email domain) also match — Jaro-Winkler fuzzy match',
  invariant: 'name-typo-tolerance',
  contacts: {
    'c-typo-correct': {
      email: 'roger@tennis.com',
      first_name: 'Roger',
      last_name: 'Federer',
    },
    // same email → cluster on exact email match; last_name has single-letter typo
    'c-typo-mistyped': {
      email: 'roger@tennis.com',
      first_name: 'Roger',
      last_name: 'Fedrer',
    },
  },
  expected: {
    clusters: [['c-typo-correct', 'c-typo-mistyped']],
    pairs: [{ a: 'c-typo-correct', b: 'c-typo-mistyped', sameCluster: true }],
  },
});
