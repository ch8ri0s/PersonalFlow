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
    const dbAccess = db as unknown as IDatabaseAccess;
    const ruleRepo = new AggregationRuleRepository(dbAccess);
    // Best-effort existence check: only record a rule for a loser that actually
    // resolves to an entity. Merge validation silently drops ids that don't
    // exist, so writing rules from the raw request would seed phantom
    // (survivor, missingId) rows that AggregateRecomputeService would later
    // union into a real cluster. If the entities table isn't queryable in this
    // context (isolated unit tests), the check is skipped. (Story 52.2 review)
    // Narrow to the only surface used (`.get`) rather than
    // `ReturnType<IDatabaseAccess['prepare']>` — that resolves to `any`, and
    // `any | null` trips @typescript-eslint/no-redundant-type-constituents.
    let entityExists: { get(id: string): unknown } | null = null;
    try {
      entityExists = dbAccess.prepare('SELECT 1 FROM entities WHERE id = ?');
    } catch {
      entityExists = null;
    }
    for (const loserId of loserIds) {
      if (loserId === survivorId) continue;
      if (entityExists && !entityExists.get(loserId)) continue;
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
