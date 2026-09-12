// SPDX-License-Identifier: EUPL-1.2
/**
 * Invariant: the phonetic CODE TIER a name pair matches on decides which side
 * of the 0.93 auto-merge line the pair lands.
 *
 * `phoneticSimilarity` returns 1.0 when the primary Double Metaphone codes
 * agree and only 0.8 when a primary matches the other name's ALTERNATE code
 * (`scoring/phoneticMatching.ts`). Run at the canonical auto-merge threshold
 * (`config/defaults.ts` → 0.93), that 0.2 difference is the difference between
 * merging two people automatically and leaving them alone:
 *
 * - "Yves Schaer" vs "Ives Schaer" — primary/primary (`AFS` both) → 0.9475 →
 *   clusters at 0.93.
 * - "Andrea Meier" vs "Andrea Meyer" — Meier is `["M","MR"]`, Meyer is
 *   `["MR","MR"]`, so only alternate/primary agree → 0.8 phonetic → 0.89
 *   composite → does NOT cluster at 0.93 (it still clusters at the 0.65
 *   review threshold — this is an auto-merge decision, not a "not a
 *   duplicate" decision).
 *
 * Both of those flipped at commit 08bad3b81, which replaced a hand-rolled
 * Simplified Double Metaphone with `natural.DoubleMetaphone` under an
 * unchanged similarity ladder: Yves/Ives used to score 0 (0.86 composite, no
 * auto-merge) and Meier/Meyer used to score 1.0 (0.94 composite, auto-merge).
 * The old default-threshold scenarios could not see either flip because both
 * pairs cluster at 0.65 before AND after. Keeping `natural` was deliberate;
 * this scenario exists so the next encoder change cannot be silent.
 *
 * @see tests/unit/services/kg/workflows/deduplication/scoring/phoneticMatching.test.ts
 */

import { defineScenario } from '../helpers';

export const scenario = defineScenario({
  id: 'phonetic-code-tier-bands',
  description:
    'At the 0.93 auto-merge threshold a primary/primary phonetic match (Yves/Ives) clusters while an alternate-code-only match (Meier/Meyer) does not',
  invariant: 'phonetic-code-tier-bands',
  threshold: 0.93,
  contacts: {
    // primary === primary ("AFS"): phonetic 1.0 → composite 0.9475
    'c-band-yves': { first_name: 'Yves', last_name: 'Schaer' },
    'c-band-ives': { first_name: 'Ives', last_name: 'Schaer' },
    // alternate-only match ("MR"): phonetic 0.8 → composite 0.89
    'c-band-meier': { first_name: 'Andrea', last_name: 'Meier' },
    'c-band-meyer': { first_name: 'Andrea', last_name: 'Meyer' },
  },
  expected: {
    clusters: [['c-band-yves', 'c-band-ives']],
    pairs: [
      { a: 'c-band-yves', b: 'c-band-ives', sameCluster: true },
      { a: 'c-band-meier', b: 'c-band-meyer', sameCluster: false },
    ],
  },
});
