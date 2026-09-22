// SPDX-License-Identifier: EUPL-1.2
/**
 * Persist merge-decided field values into the survivorship layer.
 *
 * `EntityProjectionService.applySurvivorship` overlays source-record
 * golden-view values on top of `entities.properties`. Merge writes the
 * latter (MergeOperationsService wins for stored values) but historically
 * left source records and pins untouched, so a survivor's Apple/LinkedIn
 * payload could hide the merged value on every contact read.
 *
 * Field pins are the Story 52.5 "explicit choice always wins" mechanism.
 * Pinning only fields that actually changed keeps later connector syncs
 * free to update unpinned fields.
 */
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { DatabaseService } from '../../../../types/services';
import type { Entity } from '../../EntityService.types';
import type { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import { FieldPinRepository } from '../../../../repositories/FieldPinRepository';
import { writeProvenanceFromMerge } from './mergeProvenanceHelpers';
import { restoreDuplicateSourceRecords } from './reassignSourceRecords';

type Db = IDatabaseAccess | DatabaseService | undefined;

export function mergedFieldChanged(before: unknown, after: unknown): boolean {
  if (Object.is(before, after)) return false;
  if (before === undefined && after === undefined) return false;
  try {
    return JSON.stringify(before) !== JSON.stringify(after);
  } catch {
    return true;
  }
}

export function collectChangedMergeFields(
  originalProperties: Record<string, unknown>,
  mergedProperties: Record<string, unknown>
): Record<string, unknown> {
  const changed: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(mergedProperties)) {
    if (value === undefined) continue;
    if (!mergedFieldChanged(originalProperties[field], value)) continue;
    changed[field] = value;
  }
  return changed;
}

/**
 * Pin each field whose merged value differs from the survivor's pre-merge
 * properties. No-ops when `db` cannot prepare statements (unit-test mocks).
 * Throws on a real pin-write failure so the merge transaction rolls back
 * instead of committing a value the read path would immediately hide.
 */
export function pinChangedMergeFields(
  db: Db,
  entityId: string,
  originalProperties: Record<string, unknown>,
  mergedProperties: Record<string, unknown>
): void {
  if (!db || typeof db.prepare !== 'function') return;

  const changed = collectChangedMergeFields(
    originalProperties,
    mergedProperties
  );
  if (Object.keys(changed).length === 0) return;

  const pinRepo = new FieldPinRepository(db as IDatabaseAccess);
  for (const [field, value] of Object.entries(changed)) {
    pinRepo.pin(entityId, field, value);
  }
}

export function persistMergedSurvivorship(opts: {
  db: Db;
  fieldProvenanceRepo: FieldProvenanceRepository;
  entityId: string;
  originalProperties: Record<string, unknown>;
  mergedProperties: Record<string, unknown>;
  entities: Entity[];
}): void {
  pinChangedMergeFields(
    opts.db,
    opts.entityId,
    opts.originalProperties,
    opts.mergedProperties
  );
  writeProvenanceFromMerge(
    opts.fieldProvenanceRepo,
    opts.entityId,
    opts.entities,
    {
      db: opts.db as IDatabaseAccess | undefined,
      existingProperties: opts.mergedProperties,
    }
  );
}

/**
 * Undo counterpart of {@link pinChangedMergeFields}. Pins whose value
 * disagrees with the pre-merge snapshot are the ones merge wrote (or a
 * later edit that undo must also roll back). Pins that still match the
 * snapshot are left alone so a pre-merge user pin survives.
 */
export function unpinPinsThatDisagreeWithSnapshot(
  db: Db,
  entityId: string,
  snapshotProperties: Record<string, unknown>
): void {
  if (!db || typeof db.prepare !== 'function') return;

  const pinRepo = new FieldPinRepository(db as IDatabaseAccess);
  for (const pin of pinRepo.getByEntity(entityId)) {
    if (!mergedFieldChanged(snapshotProperties[pin.field], pin.value)) {
      continue;
    }
    pinRepo.unpin(entityId, pin.field);
  }
}

/**
 * Roll back the survivorship side-effects of a merge: unpin fields the
 * merge hid the snapshot behind, and move reassigned source records back
 * onto each restored duplicate.
 */
export function revertMergedSurvivorship(opts: {
  db: Db;
  entityId: string;
  originalProperties?: Record<string, unknown>;
  duplicateIds: string[];
}): void {
  if (opts.originalProperties) {
    unpinPinsThatDisagreeWithSnapshot(
      opts.db,
      opts.entityId,
      opts.originalProperties
    );
  }
  for (const duplicateId of opts.duplicateIds) {
    restoreDuplicateSourceRecords(
      opts.db as IDatabaseAccess | undefined,
      opts.entityId,
      duplicateId
    );
  }
}

/** Undo-path wrapper: locate the target snapshot and revert pins + records. */
export function revertMergedSurvivorshipFromSnapshots(opts: {
  db: Db;
  targetEntityId: string;
  sourceEntityIds: string[];
  snapshots: Array<{ entity_id: string; snapshot_data?: unknown }>;
}): void {
  const targetSnapshot = opts.snapshots.find(
    (snapshot) => snapshot.entity_id === opts.targetEntityId
  );
  revertMergedSurvivorship({
    db: opts.db,
    entityId: opts.targetEntityId,
    originalProperties: targetSnapshot
      ? ((targetSnapshot.snapshot_data as Record<string, unknown>) ?? {})
      : undefined,
    duplicateIds: opts.sourceEntityIds,
  });
}
