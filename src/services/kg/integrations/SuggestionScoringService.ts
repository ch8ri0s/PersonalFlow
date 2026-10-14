// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionScoringService - Story 5.7: Smart Gmail Contact Suggestion Intelligence
 *
 * Computes composite relevance scores for contact suggestions using
 * frequency and recency signals. Pure deterministic — no AI model dependency.
 *
 * Scoring formula:
 *   composite = frequency * 0.5 + recency * 0.5 + company_bonus
 *   Clamped to [0.0, 1.0]
 *
 * Privacy-first: Only processes email metadata counts and timestamps.
 */
import type {
  ScoringInput,
  ScoringResult,
} from './SuggestionScoringService.types';
import { RECENCY_HALF_LIFE_DAYS, MS_PER_DAY } from './recencyConstants';

/** log2(50) pre-computed for frequency normalization */
const LOG2_50 = Math.log2(50);

/** ln(2) for recency decay calculation */
const LN2 = 0.693;

/**
 * Recency half-life in days. Shared with the gap-analysis `stale_interaction`
 * rule (Story 49.1) via `recencyConstants` so the two never diverge.
 */
const HALF_LIFE_DAYS = RECENCY_HALF_LIFE_DAYS;

export class SuggestionScoringService {
  /**
   * Compute frequency score using log-normalized occurrence count.
   * Rewards email volume with diminishing returns.
   *
   * 1 email = 0.18, 5 = 0.45, 10 = 0.61, 50+ = 1.0
   */
  computeFrequencyScore(count: number): number {
    if (count <= 0) return 0;
    return Math.min(Math.log2(count + 1) / LOG2_50, 1.0);
  }

  /**
   * Compute recency score using exponential decay with 90-day half-life.
   * Rewards recent contacts, penalizes stale ones.
   *
   * Today = 1.0, 30d = 0.79, 90d = 0.50, 365d = 0.06
   */
  computeRecencyScore(lastSeenAt: string): number {
    const daysAgo = (Date.now() - new Date(lastSeenAt).getTime()) / MS_PER_DAY;
    if (daysAgo < 0) return 1.0; // Future date = treat as today
    return Math.exp((-LN2 * daysAgo) / HALF_LIFE_DAYS);
  }

  /**
   * Compute the full composite score for a suggestion.
   *
   * composite = frequency * 0.5 + recency * 0.5 + company_bonus
   * Clamped to [0.0, 1.0]
   */
  computeScore(input: ScoringInput): ScoringResult {
    const frequency_score = this.computeFrequencyScore(input.occurrence_count);
    const recency_score = this.computeRecencyScore(input.last_seen_at);

    let company_bonus = 0;
    if (input.has_company_kg_match) {
      company_bonus = 0.1;
    } else if (input.has_company_extracted) {
      company_bonus = 0.05;
    }

    const raw = frequency_score * 0.5 + recency_score * 0.5 + company_bonus;
    const composite_score = Math.min(raw, 1.0);

    return {
      frequency_score,
      recency_score,
      company_bonus,
      composite_score,
    };
  }
}
