// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleWriteBackTap -- the Story 53.7 (AC1) KG-edit tap that pushes a
 * PersonalFLOW contact edit onto the Apple connector's LOCAL side so the next
 * engine run decides `COPY_LOCAL_TO_REMOTE` / `DELETE_REMOTE` from the
 * vdirsyncer decision table -- NOT a bespoke push around the engine.
 *
 * The architectural spine (Story 53.7 Dev Notes): a KG contact edit updates
 * the contact's `'apple'` source-record payload via {@link AppleLocalStore};
 * the engine then sees `local.changed` and copies/deletes on Apple. This is
 * exactly the shape Story 54.4 (Outlook write-back) reuses with
 * `connector='outlook'`.
 *
 * Invariants enforced here:
 *  - UNLINKED contacts are a NO-OP. If the entity has no live `'apple'` source
 *    record, this tap never creates one -- linking is sync/import's job
 *    (same-source dedup rule; the write path must never mint entities/records).
 *  - PER-FIELD reconciliation, never `{...incoming, ...existing}`. Only mapped
 *    fields are projected onto a COPY of the last-observed Apple payload, and
 *    unmanaged fields (methods/addresses/birthday/container ids) are preserved
 *    untouched -- never a whole-card overwrite.
 *  - An edit that touches NO mapped field does NOT write (no spurious
 *    `local.changed` -> no spurious uploads).
 *  - Delete -> `AppleLocalStore.tombstone` (engine decides `DELETE_REMOTE`).
 *
 * @module plugins/apple-contacts/sync/AppleWriteBackTap
 */

import type { RawRecord } from '../../../services/kg/sync/SyncConnector.types';
import type { ContactSourceRecord } from '../../../repositories/ContactSourceRecordRepository';
import type { PluginEntityChange } from '../../core/types';
import { logger } from '../../../utils/logger';
import {
  APPLE_SOURCE_CONNECTOR,
  isAppleSourceRecordTombstoned,
} from './AppleLocalStore';

/**
 * KG snake_case field -> Apple `RawRecord` payload key (the shape
 * `AppleSyncConnector.translateEvent` stores and `AppleLocalStore` holds).
 * Deliberately scoped to the scalar name/org/note surface; multi-value
 * families (emails/phones/addresses) are widened separately (Story 53.7 AC2 /
 * `AppleContactsWriteBack.FIELD_MAP`). Declared locally rather than imported
 * so this tap does not couple to that concurrently-evolving module.
 */
export const APPLE_WRITE_BACK_FIELD_MAP: Readonly<Record<string, string>> = {
  first_name: 'first_name',
  last_name: 'last_name',
  middle_name: 'middle_name',
  company: 'organization',
  job_title: 'job_title',
  department: 'department',
  bio: 'note',
};

/** Narrow read surface the tap needs from the 52.1 raw layer. */
export interface AppleWriteBackTapSourceRecords {
  getByEntity(entityId: string): ContactSourceRecord[];
}

/** Narrow write surface the tap needs from {@link AppleLocalStore}. */
export interface AppleWriteBackTapLocalStore {
  write(input: { ident: string; payload: RawRecord }): Promise<unknown>;
  tombstone(ident: string): Promise<void>;
}

export interface AppleWriteBackTapDeps {
  sourceRecordRepo: AppleWriteBackTapSourceRecords;
  localStore: AppleWriteBackTapLocalStore;
  /** Debounced, single-flight engine-run trigger shared with the watch + poll. */
  triggerSync: () => void;
}

/** Normalize a KG property value to the Apple payload's absent-sentinel (`null`)
 * vs a concrete value, so an undefined/empty KG field never reads as a content
 * change against a stored `null`. */
function normalizeFieldValue(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return value;
  // Only primitives stringify meaningfully; an object/array here is an
  // unmappable shape for a scalar Apple field — treat as absent rather than
  // writing '[object Object]' to the card.
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

export class AppleWriteBackTap {
  constructor(private readonly deps: AppleWriteBackTapDeps) {}

  /** The subscriber handed to `ctx.onEntityChange`. Never throws — a tap error
   * must not disturb the KG mutation it observed. */
  readonly onEntityChange = (change: PluginEntityChange): void => {
    void this.handleChange(change).catch((error) => {
      logger.warn('AppleWriteBackTap: failed to project KG edit onto Apple', {
        entityId: change.entityId,
        operation: change.operation,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  };

  async handleChange(change: PluginEntityChange): Promise<void> {
    const record = this.findLiveAppleRecord(change.entityId);
    if (!record?.remoteId) return; // unlinked contact — never fabricate a record

    if (change.operation === 'deleted') {
      await this.deps.localStore.tombstone(record.remoteId);
      this.deps.triggerSync();
      return;
    }

    // created/updated: project the golden fields onto the Apple payload.
    const props = change.entity?.properties;
    if (!props) return;
    const projected = projectMappedFields(
      record.payload as RawRecord | null,
      record.remoteId,
      props
    );
    if (!projected) return; // no mapped field changed — no spurious write

    await this.deps.localStore.write({
      ident: record.remoteId,
      payload: projected,
    });
    this.deps.triggerSync();
  }

  private findLiveAppleRecord(
    entityId: string
  ): ContactSourceRecord | undefined {
    return this.deps.sourceRecordRepo
      .getByEntity(entityId)
      .find(
        (r) =>
          r.connector === APPLE_SOURCE_CONNECTOR &&
          !isAppleSourceRecordTombstoned(r)
      );
  }
}

/**
 * Per-field project the mapped KG golden values onto the last-observed Apple
 * payload. Returns the new payload when at least one mapped field changed, or
 * `null` when nothing mapped changed (caller skips the write). The base is a
 * shallow copy of the existing payload so unmanaged fields
 * (methods/addresses/container ids) survive untouched — never a whole-card
 * overwrite, never `{...incoming, ...existing}` of two contact sources.
 */
export function projectMappedFields(
  existing: RawRecord | null,
  ident: string,
  props: Record<string, unknown>
): RawRecord | null {
  // Base is a shallow copy of the existing payload with the identity key
  // pinned to the source record's remote id — unmanaged fields survive.
  // (Spreading null/undefined is a safe no-op.)
  const base: RawRecord = { ...existing, ident };

  let dirty = false;
  for (const [kgField, appleKey] of Object.entries(
    APPLE_WRITE_BACK_FIELD_MAP
  )) {
    if (!Object.hasOwn(props, kgField)) continue; // field not part of this edit
    const next = normalizeFieldValue(props[kgField]);
    const current = (base[appleKey] as string | null | undefined) ?? null;
    if (current !== next) {
      base[appleKey] = next;
      dirty = true;
    }
  }

  return dirty ? base : null;
}
