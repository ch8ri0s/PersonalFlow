// SPDX-License-Identifier: EUPL-1.2
/**
 * Cost accounting from token usage + per-model pricing (USD per 1M tokens).
 */

export function computeCost(usage, pricing) {
  const inTok = usage?.inputTokens ?? 0;
  const outTok = usage?.outputTokens ?? 0;
  // If the provider reported an exact billed cost, trust it.
  if (typeof usage?.costUsd === 'number' && usage.costUsd > 0) {
    return usage.costUsd;
  }
  return (
    (inTok / 1_000_000) * (pricing?.in_per_mtok ?? 0) +
    (outTok / 1_000_000) * (pricing?.out_per_mtok ?? 0)
  );
}

/** Rough token estimate for a string (~4 chars/token) — for pre-run estimates. */
export function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}
