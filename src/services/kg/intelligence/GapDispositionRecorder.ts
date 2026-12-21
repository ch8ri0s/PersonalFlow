// SPDX-License-Identifier: EUPL-1.2
/**
 * GapDispositionRecorder (Epic 49, Story 49.4) — appends a dismiss, snooze or
 * clear on a contact's gap as an immutable `gap_disposition` observation.
 *
 * Nothing is updated or deleted, no entity or relation timestamp moves (so the
 * write can never count as continuity evidence), and nothing is written to the
 * audit log: the observations are the provenance record until Epic 40.
 *
 * Validation, before anything is written:
 * - the contact must be one `gapAnalysis` accepts (same error contract);
 * - `dismiss` and `snooze` must target a gap `analyze` currently emits, hidden
 *   or not, so a dismissal cannot pre-hide a gap that does not exist yet;
 * - a snooze lasts 1 to 365 whole days;
 * - `clear` needs an active disposition for that gap type (a dismissal still in
 *   force or an unexpired snooze), which it reverts. Clearing an expired snooze
 *   or an ended dismissal would revive an older one below it, so it is refused.
 * The final liveness check and the insert share one transaction, so a merge
 * landing in between cannot leave a disposition on a deleted loser.
 */

import * as crypto from 'node:crypto';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import {
  GAP_DISPOSITION_OBSERVATION_TYPE,
  type ObservationRepository,
} from '../../../repositories/ObservationRepository';
import type {
  GapDispositionRecord,
  RecordGapDispositionOptions,
} from '../IntelligenceService.types';
import { MS_PER_DAY } from '../integrations/recencyConstants';
import { ValidationError } from '../../../utils/errors';
import type { GapAnalysisService } from './GapAnalysisService';
import { GAP_ORDER } from './gapPrimitives';
import {
  activeDisposition,
  effectiveDisposition,
  readDispositionContexts,
  type GapDispositionReader,
} from './gapDisposition';

export const MIN_SNOOZE_DAYS = 1;
export const MAX_SNOOZE_DAYS = 365;

const MAX_REASON_LENGTH = 500;

/** Reject malformed input before any read or write. */
function validateOptions(options: RecordGapDispositionOptions): void {
  const { gap_type, action, snooze_days, reason } = options;
  if (!GAP_ORDER.includes(gap_type)) {
    throw new ValidationError('Unknown gap type', { gap_type });
  }
  if (!['dismiss', 'snooze', 'clear'].includes(action)) {
    throw new ValidationError('Unknown gap disposition action', { action });
  }
  if (action === 'snooze') {
    if (
      !Number.isInteger(snooze_days) ||
      snooze_days! < MIN_SNOOZE_DAYS ||
      snooze_days! > MAX_SNOOZE_DAYS
    ) {
      throw new ValidationError(
        `snooze_days must be a whole number from ${MIN_SNOOZE_DAYS} to ${MAX_SNOOZE_DAYS}`,
        { snooze_days }
      );
    }
  } else if (snooze_days !== undefined) {
    throw new ValidationError('snooze_days applies to snooze only', {
      action,
      snooze_days,
    });
  }
  if (reason !== undefined && reason.length > MAX_REASON_LENGTH) {
    throw new ValidationError('reason is too long', {
      max: MAX_REASON_LENGTH,
    });
  }
}

export class GapDispositionRecorder {
  constructor(
    private readonly db: IDatabaseAccess,
    private readonly gapAnalysis: Pick<GapAnalysisService, 'analyzeDetailed'>,
    private readonly reader: GapDispositionReader,
    private readonly observations: Pick<ObservationRepository, 'create'>
  ) {}

  /** Append one disposition; throws on invalid input (see the module rules). */
  async record(
    options: RecordGapDispositionOptions
  ): Promise<GapDispositionRecord> {
    validateOptions(options);
    const { entity_id, gap_type, action } = options;

    // Same contact validation and error contract as gapAnalysis.
    const { gaps, lastInteractionMs } = await this.gapAnalysis.analyzeDetailed(
      entity_id,
      { include_dismissed: true }
    );
    if (action !== 'clear' && !gaps.some((g) => g.gap_type === gap_type)) {
      throw new ValidationError('This gap is not currently shown', {
        entity_id,
        gap_type,
      });
    }

    return this.db.withTransaction(() => {
      this.assertLiveContact(entity_id);
      const now = Date.now();
      const revertsId =
        action === 'clear'
          ? this.dispositionToClear(options, lastInteractionMs, now)
          : null;
      const id = crypto.randomUUID();
      const snoozeUntil =
        action === 'snooze'
          ? new Date(now + options.snooze_days! * MS_PER_DAY).toISOString()
          : null;
      const observedAt = this.observations.create({
        id,
        entity_id,
        observation_type: GAP_DISPOSITION_OBSERVATION_TYPE,
        category: 'user_action',
        content: `${action} ${gap_type}`,
        properties: {
          gap_type,
          action,
          ...(snoozeUntil && { snooze_until: snoozeUntil }),
          ...(options.reason && { reason: options.reason }),
          ...(revertsId && { reverts_id: revertsId }),
        },
        confidence: 1.0,
        source: 'gap_analysis',
        created_by: options.created_by,
      });
      return {
        id,
        entity_id,
        gap_type,
        action,
        observed_at: observedAt,
        snooze_until: snoozeUntil,
        reverts_id: revertsId,
      };
    });
  }

  /** Re-checked inside the write transaction: a merge may have run since `analyze`. */
  private assertLiveContact(entityId: string): void {
    const rows = this.db
      .prepare(
        `SELECT id FROM entities
         WHERE id = ? AND type = 'Contact' AND is_current = 1
           AND deleted_at IS NULL`
      )
      .all(entityId) as { id: string }[];
    if (rows.length === 0) {
      throw new Error(`gapDisposition: contact ${entityId} not found`);
    }
  }

  /** The active disposition (own or inherited by merge) that a clear reverts. */
  private dispositionToClear(
    { entity_id, gap_type }: RecordGapDispositionOptions,
    lastInteractionMs: number | null,
    now: number
  ): string {
    const context = readDispositionContexts(this.reader, [entity_id], now).get(
      entity_id
    );
    const current = effectiveDisposition(context?.dispositions ?? [], gap_type);
    const active = activeDisposition(context, gap_type, lastInteractionMs, now);
    if (!current || !active) {
      throw new ValidationError('There is no active disposition to clear', {
        entity_id,
        gap_type,
      });
    }
    return current.id;
  }
}
