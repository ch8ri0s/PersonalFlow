// SPDX-License-Identifier: EUPL-1.2
/**
 * Deterministic similarity primitives for the contact matcher task.
 *
 * In production these come from `fuzzball` (fuzzy) and an in-file double
 * metaphone (phonetic); here they are simple, deterministic stand-ins so the
 * blend can be unit-tested exactly. READ-ONLY context — do not edit.
 */

/** Levenshtein-based fuzzy ratio in [0,1], case-insensitive. */
export function fuzzyRatio(a: string, b: string): number {
  const s1 = (a ?? '').toLowerCase();
  const s2 = (b ?? '').toLowerCase();
  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1;
  return (maxLen - levenshtein(s1, s2)) / maxLen;
}

/** Phonetic similarity in [0,1]: 1 when phonetic codes match, else 0. */
export function phoneticSimilarity(a: string, b: string): number {
  const c1 = phoneticCode(a);
  const c2 = phoneticCode(b);
  if (!c1 && !c2) return 1;
  if (!c1 || !c2) return 0;
  return c1 === c2 ? 1 : 0;
}

function phoneticCode(s: string): string {
  const letters = (s ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return '';
  let out = letters[0];
  for (let i = 1; i < letters.length; i++) {
    if (!'aeiou'.includes(letters[i])) out += letters[i];
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}
