// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for SuggestionScoringService
 * Story 5.7: Smart Gmail Contact Suggestion Intelligence
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */

/** Input data for computing a suggestion score */
export interface ScoringInput {
  occurrence_count: number;
  last_seen_at: string;   // ISO date
  first_seen_at: string;  // ISO date
  has_company_kg_match: boolean;
  has_company_extracted: boolean;
}

/** Detailed scoring breakdown */
export interface ScoringResult {
  frequency_score: number;  // 0.0-1.0
  recency_score: number;    // 0.0-1.0
  company_bonus: number;    // 0.0, 0.05, or 0.1
  composite_score: number;  // Final 0.0-1.0
}
