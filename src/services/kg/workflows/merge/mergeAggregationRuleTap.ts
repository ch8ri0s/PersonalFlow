// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.2 Phase B: additive, non-fatal tap that records `keep_together`
 * aggregation rules for the survivor of a merge against each of its losers.
 *
 * Extracted out of EntityMergeService (which sits at the `max-lines` budget)
 * so each call site there is a single line. Owns the try/catch and
 * repository construction itself — a rule-write failure must never surface
 * to the caller of a merge (dual-path bridge: legacy undo stays untouched).
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { DatabaseService } from '../../../../types/services';
import { AggregationRuleRepository } from '../../../../repositories/AggregationRuleRepository';
import { logger } from '../../../../utils/logger';
import type { EntityMergeOptions } from '../EntityMergeService.types';
import type { MergeWithFieldSelectionsRequest } from '../../../../types/merge';

type Db = IDatabaseAccess | DatabaseService | undefined;

/** Tap for `EntityMergeService.mergeEntities`. */
export function tapMergeEntities(db: Db, options: EntityMergeOptions): void {
  recordKeepTogetherRules(
    db,
    options.primary_entity_id,
    options.duplicate_entity_ids,
    options.user_id
  );
}

/** Tap for `EntityMergeService.mergeWithFieldSelections`. */
export function tapMergeWithFieldSelections(
  db: Db,
  request: MergeWithFieldSelectionsRequest
): void {
  recordKeepTogetherRules(
    db,
    request.representative_entity_id,
    request.duplicate_entity_ids
  );
}

function recordKeepTogetherRules(
  db: Db,
  survivorId: string,
  loserIds: string[],
  createdBy?: string
): void {
  try {
    if (!db) return;
    const ruleRepo = new AggregationRuleRepository(
      db as unknown as IDatabaseAccess
    );
    for (const loserId of loserIds) {
      ruleRepo.upsert({
        recordA: survivorId,
        recordB: loserId,
        rule: 'keep_together',
        source: 'manual_merge',
        createdBy: createdBy ?? null,
      });
    }
  } catch (error) {
    logger.warn('EntityMergeService: keep_together rule write failed', {
      survivorId,
      error: (error as Error).message,
    });
  }
}
