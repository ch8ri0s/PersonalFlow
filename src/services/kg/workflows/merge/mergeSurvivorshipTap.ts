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

/** `entities[0]` is the survivor; the rest are the merged-away duplicates. */
export function persistMergedSurvivorship(opts: {
  db: Db;
  fieldProvenanceRepo: FieldProvenanceRepository;
  mergedProperties: Record<string, unknown>;
  entities: Entity[];
}): void {
  const [survivor] = opts.entities;
  pinChangedMergeFields(
    opts.db,
    survivor.id,
    survivor.properties ?? {},
    opts.mergedProperties
  );
  writeProvenanceFromMerge(
    opts.fieldProvenanceRepo,
    survivor.id,
    opts.entities,
    {
      db: opts.db as IDatabaseAccess | undefined,
      existingProperties: opts.mergedProperties,
    }
  );
}
