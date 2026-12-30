// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.2 Phase B: additive, non-fatal tap that records `keep_together`
 * aggregation rules for the survivor of a merge against each of its losers.
 *
 * Extracted out of EntityMergeService (which sits at the `max-lines` budget)
 * so each call site there is a single line. Owns the try/catch and
 * repository construction itself — a rule-write failure must never surface
 * to the caller of a merge.
 *
 * DW-24: undo removes the rule its merge wrote (`dropMergeKeepTogetherRules`),
 * so a "Not duplicates" decision on the restored pair is recorded again.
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
    // Structural type: IDatabaseAccess['prepare'] returns `any`, which would
    // make a `| null` union redundant (no-redundant-type-constituents).
    let entityExists: { get: (id: string) => unknown } | null = null;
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

/**
 * DW-24: called by the merge undo, inside its transaction. Deletes the
 * `keep_together` rule a merge wrote between the survivor and each restored
 * loser (source `manual_merge`). Any other rule on the pair (a later
 * keep_separate, a migration-sourced rule) is left alone. Without this, the
 * orphaned keep_together beat every later dismissal of the pair.
 * Best-effort like the merge-side tap: a rule-store failure is logged and
 * never blocks the user's undo of their contacts.
 */
export function dropMergeKeepTogetherRules(
  db: Db,
  survivorId: string,
  loserIds: string[]
): void {
  if (!db || typeof (db as IDatabaseAccess).prepare !== 'function') return;
  try {
    const ruleRepo = new AggregationRuleRepository(db as IDatabaseAccess);
    for (const loserId of loserIds) {
      if (loserId === survivorId) continue;
      const rule = ruleRepo.getRule(survivorId, loserId);
      if (rule?.rule === 'keep_together' && rule.source === 'manual_merge') {
        ruleRepo.delete(survivorId, loserId);
      }
    }
  } catch (error) {
    logger.warn('EntityMergeService: keep_together rule removal failed', {
      survivorId,
      error: (error as Error).message,
    });
  }
}
