// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship Strength IPC Operations (Story 11.2)
 *
 * Types for `kg:strength:*` channels handled by
 * `src/electron/handlers/migrated/strengthHandlers.ts`.
 *
 * Channel pattern: kg:strength:${methodName}
 */

import type { ServiceResult } from '../createIPCClient';

export type StrengthBand = 'strong' | 'good' | 'weak' | 'cold' | 'none';

/** camelCase view of a stored `relationship_scores` row. */
export interface RelationshipStrength {
  contactId: string;
  score: number;
  band: StrengthBand;
  recency: number;
  frequency: number;
  mix: number;
  coattend: number;
  daysSinceLast: number | null;
  interactions12m: number;
  lastInteractionAt: string | null;
  hasEmail12m: boolean;
  hasCalendar12m: boolean;
  meetingCount: number;
  formulaVersion: number;
  /** Epoch ms of the computation. */
  computedAt: number;
}

export interface StrengthOperations {
  /** Stored score, or `null` when none has been computed yet. */
  get: (params: {
    contactId: string;
  }) => Promise<ServiceResult<RelationshipStrength | null>>;
  /** Recompute one contact now and return the fresh score. */
  recompute: (params: {
    contactId: string;
  }) => Promise<ServiceResult<RelationshipStrength>>;
  /** Scores for `contactIds`, or every score when omitted. */
  list: (params: {
    contactIds?: string[];
  }) => Promise<ServiceResult<RelationshipStrength[]>>;
}
