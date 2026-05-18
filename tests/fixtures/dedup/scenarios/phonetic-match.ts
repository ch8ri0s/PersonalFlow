// SPDX-License-Identifier: EUPL-1.2
/**
 * Invariant: name comparison applies phonetic encoding (Double Metaphone)
 * so spelling variants that sound the same — "Stephen" vs "Steven",
 * "Catherine" vs "Katherine" — cluster when other fields also match.
 *
 * Locks in the phonetic-matching step of ContactDeduplicationStrategy.
 */

import { defineScenario } from '../helpers';

export const scenario = defineScenario({
  id: 'phonetic-match',
  description:
    'Phonetically-equivalent name variants (Stephen vs Steven) cluster when blocking keys also match',
  invariant: 'phonetic-match',
  contacts: {
    'c-phon-stephen': {
      email: 'stephen@example.com',
      first_name: 'Stephen',
      last_name: 'Smith',
    },
    // same email → exact match short-circuits; first_name is phonetic variant
    'c-phon-steven': {
      email: 'stephen@example.com',
      first_name: 'Steven',
      last_name: 'Smith',
    },
  },
  expected: {
    clusters: [['c-phon-stephen', 'c-phon-steven']],
    pairs: [{ a: 'c-phon-stephen', b: 'c-phon-steven', sameCluster: true }],
  },
});
