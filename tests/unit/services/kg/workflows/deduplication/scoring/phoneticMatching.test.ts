// SPDX-License-Identifier: EUPL-1.2
/**
 * Characterization ("golden corpus") tests for the dedup phonetic encoder.
 *
 * ## Read this before "fixing" a failure here
 *
 * Every number and every code pair in this file is the OBSERVED output of
 * `natural.DoubleMetaphone` (package `natural`, currently 8.x) as wired up in
 * `scoring/phoneticMatching.ts`. They were captured by running the real module,
 * not derived from the Double Metaphone paper.
 *
 * These values CHANGED at commit 08bad3b81, which — under a title that read as
 * a pure module split — replaced a hand-rolled "Simplified Double Metaphone"
 * with `natural.DoubleMetaphone`. The similarity ladder (1.0 primary/primary,
 * 0.8 primary/alternate, 0.7 alternate/alternate, else 0) was untouched; the
 * ENCODER underneath it moved. Keeping `natural` was a deliberate decision: it
 * is the more correct algorithm and it aligns this module with
 * `blocking/BlockingKeyService.ts` and `scoring/FellegiSunterMatcher.ts`, which
 * already construct `new natural.DoubleMetaphone()`.
 *
 * So: a diff in this file does NOT mean the test is wrong. It means the encoder
 * changed, or the `natural` dependency moved. That is a dedup behavior change —
 * pairs shift across the canonical bands in
 * `deduplication/config/defaults.ts` (auto-merge 0.93 / review 0.65), which is
 * exactly what nobody noticed the first time. Re-baseline these numbers only
 * after deciding the new encoder is what should ship, and say so in the commit.
 *
 * The corpus deliberately includes the pairs whose band membership moved at
 * 08bad3b81 (Meier/Meyer, Olivier/Oliver, Yves/Ives, Chris/Kris, Tom/Thomas)
 * plus at least one pair per branch of `phoneticSimilarity`, including the two
 * that had zero coverage before this file existed.
 */

import { describe, it, expect } from 'vitest';
import {
  encodeDoubleMetaphone,
  phoneticSimilarity,
} from '../../../../../../../src/services/kg/workflows/deduplication/scoring/phoneticMatching';

/** One pinned corpus row: inputs, their codes, and the resulting similarity. */
interface PhoneticCase {
  /** Which branch of `phoneticSimilarity` this row exercises. */
  branch:
    | 'primary===primary (1.0)'
    | 'primary1===alt2 (0.8)'
    | 'alt1===primary2 (0.8)'
    | 'alt1===alt2 (0.7)'
    | 'no match (0)'
    | 'empty guard (0)';
  a: string;
  b: string;
  /** [primary, alternate] for `a` — observed output of natural.DoubleMetaphone. */
  codesA: [string, string];
  /** [primary, alternate] for `b`. */
  codesB: [string, string];
  score: number;
  /** Why this row is in the corpus. */
  note: string;
}

const CORPUS: ReadonlyArray<PhoneticCase> = [
  // --- 1.0: primary code identical -----------------------------------------
  {
    branch: 'primary===primary (1.0)',
    a: 'Stephen',
    b: 'Steven',
    codesA: ['STFN', 'STFN'],
    codesB: ['STFN', 'STFN'],
    score: 1.0,
    note: 'Scores 1.0 under BOTH the old hand-rolled encoder and natural — which is why the pre-existing phonetic-match fixture detected nothing at 08bad3b81.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Chris',
    b: 'Kris',
    codesA: ['KR', 'KR'],
    codesB: ['KR', 'KR'],
    score: 1.0,
    note: 'Was 0 under the old encoder; natural collapses initial C/K.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Christoph',
    b: 'Kristof',
    codesA: ['KRTF', 'KRTF'],
    codesB: ['KRTF', 'KRTF'],
    score: 1.0,
    note: 'Was 0 under the old encoder.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Tom',
    b: 'Thomas',
    codesA: ['TM', 'TM'],
    codesB: ['TM', 'TM'],
    score: 1.0,
    note: 'Was 0 under the old encoder — a nickname now matches its long form outright.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Rachel',
    b: 'Raquel',
    codesA: ['RKL', 'RKL'],
    codesB: ['RKL', 'RKL'],
    score: 1.0,
    note: 'Was 0 under the old encoder.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Yves',
    b: 'Ives',
    codesA: ['AFS', 'AFS'],
    codesB: ['AFS', 'AFS'],
    score: 1.0,
    note: 'Was 0 under the old encoder. "Yves Schaer" vs "Ives Schaer" moved 0.86 -> 0.9475, i.e. across the 0.93 auto-merge line on names alone.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Catherine',
    b: 'Katherine',
    codesA: ['K0RN', 'KTRN'],
    codesB: ['K0RN', 'KTRN'],
    score: 1.0,
    note: 'Both spellings encode identically, primary AND alternate.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Müller',
    b: 'Mueller',
    codesA: ['MLR', 'MLR'],
    codesB: ['MLR', 'MLR'],
    score: 1.0,
    note: 'Umlaut vs. ae/oe/ue transliteration — load-bearing for a Swiss contact book.',
  },
  {
    branch: 'primary===primary (1.0)',
    a: 'Joachim',
    b: 'Jochim',
    codesA: ['JXM', 'AKM'],
    codesB: ['JXM', 'AKM'],
    score: 1.0,
    note: 'Matches on primary, so the 0.7 alternate branch is never reached even though both codes agree.',
  },

  // --- 0.8: primary of A equals ALTERNATE of B ------------------------------
  // (uncovered branch before this file: phoneticMatching.ts line 37)
  {
    branch: 'primary1===alt2 (0.8)',
    a: 'Meyer',
    b: 'Meier',
    codesA: ['MR', 'MR'],
    codesB: ['M', 'MR'],
    score: 0.8,
    note: 'Argument ORDER selects the branch: primary1 "MR" === alt2 "MR". Was 1.0 under the old encoder; same-first-name + Meier/Meyer drops 0.94 -> 0.87 and STOPS auto-merging.',
  },
  {
    branch: 'primary1===alt2 (0.8)',
    a: 'Mayer',
    b: 'Maier',
    codesA: ['MR', 'MR'],
    codesB: ['M', 'MR'],
    score: 0.8,
    note: 'Same shape as Meyer/Meier for the a/ay spelling family.',
  },
  {
    branch: 'primary1===alt2 (0.8)',
    a: 'Oliver',
    b: 'Olivier',
    codesA: ['ALFR', 'ALFR'],
    codesB: ['ALF', 'ALFR'],
    score: 0.8,
    note: 'Was 1.0 under the old encoder.',
  },

  // --- 0.8: ALTERNATE of A equals primary of B ------------------------------
  {
    branch: 'alt1===primary2 (0.8)',
    a: 'Meier',
    b: 'Meyer',
    codesA: ['M', 'MR'],
    codesB: ['MR', 'MR'],
    score: 0.8,
    note: 'The mirror of the row above: alt1 "MR" === primary2 "MR". Both orders must score identically.',
  },
  {
    branch: 'alt1===primary2 (0.8)',
    a: 'Olivier',
    b: 'Oliver',
    codesA: ['ALF', 'ALFR'],
    codesB: ['ALFR', 'ALFR'],
    score: 0.8,
    note: 'Mirror of Oliver/Olivier.',
  },

  // --- 0.7: alternates agree, primaries do not ------------------------------
  // (uncovered branch before this file: phoneticMatching.ts line 39)
  {
    branch: 'alt1===alt2 (0.7)',
    a: 'Smith',
    b: 'Smit',
    codesA: ['SM0', 'XMT'],
    codesB: ['SMT', 'XMT'],
    score: 0.7,
    note: 'Only the alternates ("XMT") agree — the weakest phonetic tier, and the tier no test exercised before.',
  },
  {
    branch: 'alt1===alt2 (0.7)',
    a: 'Judith',
    b: 'Judit',
    codesA: ['JT0', 'ATT'],
    codesB: ['JTT', 'ATT'],
    score: 0.7,
    note: 'Trailing -th vs -t: primaries diverge on the TH, alternates both land on "ATT".',
  },
  {
    branch: 'alt1===alt2 (0.7)',
    a: 'Fischer',
    b: 'Wischer',
    codesA: ['FXR', 'FSKR'],
    codesB: ['AXR', 'FSKR'],
    score: 0.7,
    note: 'Different surnames that share an alternate — 0.7 is deliberately weak so this does not drag a pair over 0.65 on its own.',
  },

  // --- 0: nothing matches ---------------------------------------------------
  {
    branch: 'no match (0)',
    a: 'Smith',
    b: 'Jones',
    codesA: ['SM0', 'XMT'],
    codesB: ['JNS', 'ANS'],
    score: 0,
    note: 'Unrelated surnames share no code.',
  },
  {
    branch: 'no match (0)',
    a: 'Schaer',
    b: 'Scherer',
    codesA: ['XR', 'XR'],
    codesB: ['XRR', 'SKRR'],
    score: 0,
    note: 'Visually similar Swiss surnames that are NOT phonetic matches — the negative case that keeps the corpus honest.',
  },
  {
    branch: 'no match (0)',
    a: '123',
    b: '!!!',
    codesA: ['', ''],
    codesB: ['', ''],
    score: 0,
    note: 'Non-alphabetic input encodes to empty codes; the `primary1 && primary2` guards must keep two EMPTY codes from counting as a match.',
  },

  // --- 0: empty-input guard -------------------------------------------------
  {
    branch: 'empty guard (0)',
    a: '',
    b: 'Smith',
    codesA: ['', ''],
    codesB: ['SM0', 'XMT'],
    score: 0,
    note: 'Missing first/last name must not match anything.',
  },
  {
    branch: 'empty guard (0)',
    a: 'Smith',
    b: '',
    codesA: ['SM0', 'XMT'],
    codesB: ['', ''],
    score: 0,
    note: 'Guard is symmetric.',
  },
];

describe('phoneticMatching (natural.DoubleMetaphone golden corpus)', () => {
  describe.each(
    CORPUS.map(
      (c) => [`${c.branch} | "${c.a}" vs "${c.b}"`, c] as [string, PhoneticCase]
    )
  )('%s', (_label, testCase) => {
    it(`encodes "${testCase.a}" and "${testCase.b}" to the pinned codes`, () => {
      expect(encodeDoubleMetaphone(testCase.a)).toEqual(testCase.codesA);
      expect(encodeDoubleMetaphone(testCase.b)).toEqual(testCase.codesB);
    });

    it(`scores exactly ${testCase.score} (${testCase.note})`, () => {
      expect(phoneticSimilarity(testCase.a, testCase.b)).toBe(testCase.score);
    });
  });

  describe('score ladder', () => {
    it('produces only the four documented score values across the corpus', () => {
      const observed = new Set(CORPUS.map((c) => phoneticSimilarity(c.a, c.b)));
      expect([...observed].sort((x, y) => x - y)).toEqual([0, 0.7, 0.8, 1.0]);
    });

    it('ranks primary/primary above primary/alternate above alternate/alternate', () => {
      expect(phoneticSimilarity('Chris', 'Kris')).toBe(1.0);
      expect(phoneticSimilarity('Meier', 'Meyer')).toBe(0.8);
      expect(phoneticSimilarity('Smith', 'Smit')).toBe(0.7);
      expect(phoneticSimilarity('Smith', 'Jones')).toBe(0);
    });
  });

  describe('encodeDoubleMetaphone', () => {
    it('returns two empty codes for an empty string', () => {
      expect(encodeDoubleMetaphone('')).toEqual(['', '']);
    });

    it('returns two empty codes for input with no phonetic content', () => {
      expect(encodeDoubleMetaphone('123')).toEqual(['', '']);
      expect(encodeDoubleMetaphone('   ')).toEqual(['', '']);
    });

    it('is case-insensitive', () => {
      expect(encodeDoubleMetaphone('MEIER')).toEqual(['M', 'MR']);
      expect(encodeDoubleMetaphone('meier')).toEqual(['M', 'MR']);
      expect(phoneticSimilarity('MEIER', 'meyer')).toBe(0.8);
    });
  });

  describe('phoneticSimilarity symmetry', () => {
    it('scores every corpus pair the same in both argument orders', () => {
      for (const { a, b } of CORPUS) {
        expect(
          phoneticSimilarity(b, a),
          `asymmetric score for "${a}" / "${b}"`
        ).toBe(phoneticSimilarity(a, b));
      }
    });
  });
});
