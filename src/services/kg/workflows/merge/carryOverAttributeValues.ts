// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge-time carry-over of custom attribute values (ADR-0047 consequences,
 * replica/architecture.md § History contract "Merges").
 *
 * Custom values live in `entity_attribute_values`, which no property merge
 * touches, so without this a merge silently drops every value the loser held.
 * Rule: the primary wins — a loser value is copied only for an attribute the
 * survivor has no value for; among losers, the first in `duplicateIds` order
 * wins. Each copy appends one `field_update` with `source: 'merge:<id>'`.
 * The loser keeps its own rows (soft delete keeps satellites).
 *
 * Runs inside the merge transaction: errors are not caught. Skips when the
 * handle has no `prepare` (unit-test doubles) or the satellite table does not
 * exist (older test harnesses), like `reassignInteractions.ts`.
 *
 * Undo deletes survivor rows still attributed to `merge:<id>` (a later user
 * edit restamps `set_by` and is left alone) and appends a clearing
 * `field_update` with `source: 'undo:<id>'`.
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { EntityAttributeValueRepository } from '../../../../repositories/EntityAttributeValueRepository';
import { ObservationRepository } from '../../../../repositories/ObservationRepository';
import { historyValue } from '../../records/attributeCodec';
import {
  reassignDuplicateInteractions,
  type MovedInteractionIds,
} from './reassignInteractions';

/**
 * True when `db` is a real handle holding the satellite `table`. Merge steps
 * skip on unit-test doubles (no `prepare`) and older test harnesses (table
 * absent). Also used by `carrySensitivity.ts`.
 */
export function hasSatellite(
  db: IDatabaseAccess | undefined,
  table = 'entity_attribute_values'
): db is IDatabaseAccess {
  if (!db || typeof db.prepare !== 'function') return false;
  const rows: unknown = db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .all(table);
  return Array.isArray(rows) && rows.length > 0;
}

/**
 * The merge-time re-homing both `EntityMergeService` paths run before the
 * loser snapshots: interactions move (DW-55), custom values are copied.
 */
export function rehomeDuplicates(
  db: IDatabaseAccess | undefined,
  duplicateIds: readonly string[],
  primaryId: string,
  mergeHistoryId: string
): MovedInteractionIds {
  const moved = reassignDuplicateInteractions(db, duplicateIds, primaryId);
  carryOverAttributeValues({ db, duplicateIds, primaryId, mergeHistoryId });
  return moved;
}

/** @returns the attribute ids copied onto the survivor. */
export function carryOverAttributeValues(opts: {
  db: IDatabaseAccess | undefined;
  duplicateIds: readonly string[];
  primaryId: string;
  mergeHistoryId: string;
  now?: () => number;
}): string[] {
  if (!hasSatellite(opts.db)) return [];

  const values = new EntityAttributeValueRepository(opts.db);
  const observations = new ObservationRepository(opts.db);
  const held = new Set(
    values.listForEntity(opts.primaryId).map((v) => v.attribute_id)
  );
  const at = (opts.now ?? Date.now)();
  const observed_at = new Date(at).toISOString();
  const source = `merge:${opts.mergeHistoryId}`;
  const copied: string[] = [];

  for (const duplicateId of opts.duplicateIds) {
    for (const value of values.listForEntity(duplicateId)) {
      if (held.has(value.attribute_id)) continue;
      held.add(value.attribute_id);
      values.upsert({
        ...value,
        entity_id: opts.primaryId,
        value_set_at: at,
        set_by: source,
      });
      observations.appendFieldUpdate({
        id: randomUUID(),
        entity_id: opts.primaryId,
        observed_at,
        data: {
          field: `attr:${value.attribute_id}`,
          list_id: null,
          old_value: null,
          new_value: historyValue(value),
          source,
        },
      });
      copied.push(value.attribute_id);
    }
  }
  return copied;
}

/**
 * Undo counterpart of {@link carryOverAttributeValues}: drop survivor rows
 * this merge copied, then record each clear in history. Must run while the
 * undo transaction is open. A value the user (or a later merge) restamped
 * is left in place — same "stay where they are" rule as interaction undo.
 *
 * @returns the attribute ids removed from the survivor.
 */
export function restoreCarriedAttributeValues(opts: {
  db: IDatabaseAccess | undefined;
  primaryId: string;
  mergeHistoryId: string;
  now?: () => number;
}): string[] {
  if (!hasSatellite(opts.db)) return [];

  const values = new EntityAttributeValueRepository(opts.db);
  const observations = new ObservationRepository(opts.db);
  const source = `merge:${opts.mergeHistoryId}`;
  const undoSource = `undo:${opts.mergeHistoryId}` as const;
  const at = (opts.now ?? Date.now)();
  const observed_at = new Date(at).toISOString();
  const removed: string[] = [];

  for (const value of values.listForEntity(opts.primaryId)) {
    if (value.set_by !== source) continue;
    values.delete(opts.primaryId, value.attribute_id);
    observations.appendFieldUpdate({
      id: randomUUID(),
      entity_id: opts.primaryId,
      observed_at,
      data: {
        field: `attr:${value.attribute_id}`,
        list_id: null,
        old_value: historyValue(value),
        new_value: null,
        source: undoSource,
      },
    });
    removed.push(value.attribute_id);
  }
  return removed;
}
