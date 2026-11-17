// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge-time carry-over and undo restore of the Sensitive flag
 * (Story 72.1, AD-22: "the flag must survive merges and undo-merge").
 *
 * - Merge: the winner is Sensitive if any input was. Runs from
 *   `deleteMergedDuplicates`, i.e. inside the merge transaction and AFTER the
 *   snapshots, so the winner's snapshot records its own pre-merge flag and a
 *   merge rollback discards the carry-over with everything else.
 * - Undo never lowers privacy (amended 2026-11-16, Olivier): every
 *   snapshotted entity whose pre-merge flag was `true` is re-marked, and no
 *   entity is ever unmarked. A winner that is sensitive only because of the
 *   merge, or that the user marked after it, stays sensitive. Snapshots older
 *   than 72.1 carry no flag: left untouched.
 *
 * Per the 72.1 decision (Q2), these flag changes write NO `consent_change`
 * audit — only direct user toggles are audited.
 *
 * Errors are not caught (the merge/undo transaction must roll back). Skips
 * when the handle has no `prepare` (unit-test doubles) or the satellite is
 * absent (older test harnesses), like `carryOverAttributeValues.ts`.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { EntitySensitivityRepository } from '../../../../repositories/EntitySensitivityRepository';
import { hasSatellite } from './carryOverAttributeValues';

const SENSITIVITY_TABLE = 'entity_sensitivity';

function repositoryFor(
  db: IDatabaseAccess | undefined
): EntitySensitivityRepository | null {
  return hasSatellite(db, SENSITIVITY_TABLE)
    ? new EntitySensitivityRepository(db)
    : null;
}

/**
 * The entity's current flag, or `undefined` when the satellite is not
 * available (the snapshot then records nothing and undo leaves it alone).
 */
export function readSensitivity(
  db: IDatabaseAccess | undefined,
  entityId: string
): boolean | undefined {
  return repositoryFor(db)?.isSensitive(entityId);
}

/** @returns true when the winner was marked because a duplicate was. */
export function carrySensitivity(opts: {
  db: IDatabaseAccess | undefined;
  duplicateIds: readonly string[];
  primaryId: string;
  now?: () => Date;
}): boolean {
  const repository = repositoryFor(opts.db);
  if (!repository) return false;
  if (repository.getSensitiveIds(opts.duplicateIds).length === 0) return false;
  repository.mark(
    opts.primaryId,
    (opts.now ?? (() => new Date()))().toISOString()
  );
  return true;
}

/** Undo: re-mark each entity whose pre-merge flag was `true`; never unmark. */
export function restoreSensitivityFromSnapshots(opts: {
  db: IDatabaseAccess | undefined;
  snapshots: ReadonlyArray<{ entity_id: string; sensitive?: boolean }>;
  now?: () => Date;
}): void {
  const repository = repositoryFor(opts.db);
  if (!repository) return;
  const markedAt = (opts.now ?? (() => new Date()))().toISOString();
  for (const snapshot of opts.snapshots) {
    if (snapshot.sensitive === true) {
      repository.mark(snapshot.entity_id, markedAt);
    }
  }
}
