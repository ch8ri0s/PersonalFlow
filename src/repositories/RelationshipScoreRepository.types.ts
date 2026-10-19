// SPDX-License-Identifier: EUPL-1.2
import type { StrengthBand } from '../services/kg/relationship/relationshipStrengthScoring';

/**
 * Story 11.2: one `relationship_scores` row. snake_case mirrors the columns;
 * the two SQLite 0/1 channel flags are surfaced as booleans.
 */
export interface RelationshipScoreRow {
  contact_id: string;
  score: number;
  band: StrengthBand;
  recency: number;
  frequency: number;
  mix: number;
  coattend: number;
  days_since_last: number | null;
  interactions_12m: number;
  last_interaction_at: string | null;
  has_email_12m: boolean;
  has_calendar_12m: boolean;
  meeting_count: number;
  formula_version: number;
  /** Epoch ms of the computation. */
  computed_at: number;
}

/** Raw facts the scorer needs for one contact (read side of the repository). */
export interface ScoringFacts {
  last_interaction_at: string | null;
  interactions_12m: number;
  has_email_12m: boolean;
  has_calendar_12m: boolean;
  meetings: Array<{ start_at: string | null; invited_count: number }>;
}
