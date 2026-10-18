// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — pure, explainable relationship-strength formula
 * (replica/architecture.md "Score formula (M12)"). No I/O, no `this`.
 *
 *   recency   = exp(-days_since_last / 45)
 *   frequency = min(1, log1p(interactions_12m) / log1p(40))
 *   mix       = 0.15 if both email and calendar interactions in 12m else 0
 *   coattend  = per-contact co-attendance strength, 0..1 (see below)
 *   score     = round(100 * clamp(0.5*recency + 0.3*frequency + 0.2*coattend + mix, 0, 1))
 *
 * Every component is returned so it can be stored and the UI can say why.
 * Bump {@link FORMULA_VERSION} whenever a constant or term changes.
 */
import {
  DEFAULT_HALF_LIFE_MONTHS,
  DEFAULT_SIZE_CAP,
} from './RelationshipInferenceService.types';
import { recencyFactor, sizeFactor } from './coAttendanceScoring';

export const FORMULA_VERSION = 1;

const DAY_MS = 86_400_000;
const RECENCY_DECAY_DAYS = 45;
const FREQUENCY_SATURATION = 40;
const MIX_BONUS = 0.15;
const W_RECENCY = 0.5;
const W_FREQUENCY = 0.3;
const W_COATTEND = 0.2;

export type StrengthBand = 'strong' | 'good' | 'weak' | 'cold' | 'none';

export interface StrengthInputs {
  now_ms: number;
  /** ISO instant of the newest interaction, or null when there is none. */
  last_interaction_at: string | null;
  interactions_12m: number;
  has_email_12m: boolean;
  has_calendar_12m: boolean;
  /** 0..1, see {@link coAttendanceStrength}. */
  coattend: number;
}

export interface StrengthResult {
  score: number;
  band: StrengthBand;
  recency: number;
  frequency: number;
  mix: number;
  coattend: number;
  days_since_last: number | null;
  interactions_12m: number;
  formula_version: number;
}

/** One meeting the contact attended (declined ones are filtered by the caller). */
export interface MeetingSample {
  start_at: string | null;
  /** Total invited = matched attendees + unmatched + ambiguous. */
  invited_count: number;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/**
 * Per-contact co-attendance strength: noisy-OR over meetings of
 * `sizeFactor x recencyFactor`, the same per-meeting contribution
 * {@link RelationshipInferenceService} uses for pairs (reused, not re-tuned).
 */
export function coAttendanceStrength(
  meetings: readonly MeetingSample[],
  nowMs: number
): number {
  let product = 1;
  for (const m of meetings) {
    const contribution = Math.min(
      1,
      sizeFactor(m.invited_count, DEFAULT_SIZE_CAP) *
        recencyFactor(m.start_at, DEFAULT_HALF_LIFE_MONTHS, nowMs)
    );
    if (contribution > 0) product *= 1 - contribution;
  }
  return clamp01(1 - product);
}

function bandFor(score: number, hasSignal: boolean): StrengthBand {
  if (!hasSignal) return 'none';
  if (score >= 70) return 'strong';
  if (score >= 45) return 'good';
  if (score >= 20) return 'weak';
  return 'cold';
}

export function computeRelationshipScore(i: StrengthInputs): StrengthResult {
  const lastMs =
    i.last_interaction_at === null
      ? Number.NaN
      : Date.parse(i.last_interaction_at);
  const hasLast = !Number.isNaN(lastMs);
  const daysSince = hasLast
    ? Math.max(0, Math.floor((i.now_ms - lastMs) / DAY_MS))
    : null;

  const recency =
    daysSince === null ? 0 : Math.exp(-daysSince / RECENCY_DECAY_DAYS);
  const interactions = Math.max(0, i.interactions_12m);
  const frequency = Math.min(
    1,
    Math.log1p(interactions) / Math.log1p(FREQUENCY_SATURATION)
  );
  const mix = i.has_email_12m && i.has_calendar_12m ? MIX_BONUS : 0;
  const coattend = clamp01(i.coattend);

  const raw =
    W_RECENCY * recency + W_FREQUENCY * frequency + W_COATTEND * coattend + mix;
  const score = Math.round(100 * clamp01(raw));
  const hasSignal = hasLast || interactions > 0 || coattend > 0;

  return {
    score,
    band: bandFor(score, hasSignal),
    recency,
    frequency,
    mix,
    coattend,
    days_since_last: daysSince,
    interactions_12m: interactions,
    formula_version: FORMULA_VERSION,
  };
}
