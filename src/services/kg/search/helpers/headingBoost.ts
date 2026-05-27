// SPDX-License-Identifier: EUPL-1.2

/**
 * Name-match boost. The KG analogue of Polaris's heading boost: lifts entities
 * whose `name` contains query tokens. Only tokens of length >= 3 are eligible
 * — drops "a"/"of"/"to" noise.
 */
export function headingBoost(
  name: string | null | undefined,
  queryTerms: string[],
  boostFactor: number = 0.05
): { boost: number; matchedTerms: string[] } {
  if (!name || queryTerms.length === 0) {
    return { boost: 0, matchedTerms: [] };
  }

  const haystack = name.toLowerCase();
  const eligible = queryTerms.filter((t) => t.length >= 3);
  if (eligible.length === 0) {
    return { boost: 0, matchedTerms: [] };
  }

  const matched = eligible.filter((t) => haystack.includes(t.toLowerCase()));

  return {
    boost: boostFactor * (matched.length / eligible.length),
    matchedTerms: matched,
  };
}
