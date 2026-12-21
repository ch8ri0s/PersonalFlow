// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleLocalStore -- the engine's `LocalStore` (Story 53.1) over the Story
 * 52.1 raw source-record layer, scoped to `this.source` (Story 54.0 AC8's
 * sync-scope/provenance split; Story 53.5 Task 2, AC4/AC6/AC7). Apple has a
 * single address book today, so `source` defaults to `APPLE_SOURCE_CONNECTOR`
 * -- but that constant is now purely the PROVENANCE value; the store's own
 * read/write scope is `this.source`.
 *
 * Keyed by the PER-CONTAINER identifier (Apple's `CNContact.identifier` under
 * `shouldUnifyResults=false` -- see `AppleChangeHistoryBridge.types.ts`), not
 * the unified-card id `AppleContactsImportSync` uses today. Each row also
 * carries `container_id` (the `CNContainer` the contact lives in) on the raw
 * payload, per FR-AR24.
 *
 * Two project-context invariants this store enforces (Dev Notes):
 *  - NEVER `{...incoming, ...existing}` onto a merged contact -- a write from
 *    THIS connector fully replaces what THIS connector last observed (the
 *    golden/aggregate view across connectors is computed at read, Story
 *    52.5 -- out of scope here).
 *  - Deletes create tombstones, never a silent row removal -- `tombstone()`
 *    re-upserts the SAME row with a `deleted: true` provenance marker
 *    (keeping the last-known payload for audit/history) rather than calling
 *    `deleteByEntity` (which would also be the wrong granularity: it deletes
 *    every connector's record for that entity, not just this connector's
 *    row).
 *
 * The 52.1 `ContactSourceRecordRepository` originally had no method to
 * enumerate every row for a connector (only `getByEntity`/
 * `getByConnectorRemoteId`, both of which require an identity this store
 * doesn't have yet on `list()`); Story 54.0 AC8 later split provenance from
 * sync scope, so `list()` now calls the SYNC-SCOPED `getBySource(this.source)`
 * rather than the provenance-scoped `getBySourceConnector`/
 * `getByConnectorRemoteId`.
 *
 * @module plugins/apple-contacts/sync/AppleLocalStore
 */

import type {
  LocalRecord,
  LocalStore,
  RawRecord,
} from '../../../services/kg/sync/SyncConnector.types';
import { contentHash } from '../../../services/kg/sync/contentHash';
import type {
  ContactSourceRecord,
  ContactSourceRecordInput,
  ContactSourceRecordRepository,
} from '../../../repositories/ContactSourceRecordRepository';
import type { SourceConnector } from '../../../types/merge-source';

/**
 * The `apple` PROVENANCE value (Story 54.0 AC8 split) -- feeds dedup
 * survivorship priority, never the store's read/write scope. That scope is
 * `this.source` (defaulting to this same string today, since Apple has a
 * single address book), which is a distinct SYNC-SCOPE concept.
 */
export const APPLE_SOURCE_CONNECTOR: SourceConnector = 'apple';

/**
 * Resolves the KG entity a per-container Apple ident's raw record hangs off
 * of -- creating a minimal entity on first sight of a brand-new ident.
 * Injected (not a direct `EntityService` import) so this store stays
 * unit-testable without a real entity service, and so 53.6's composition
 * root decides how/when entities actually get provisioned.
 */
export interface AppleEntityResolver {
  resolveEntityId(ident: string, payload: RawRecord): Promise<string>;
}

/** True when a raw record was tombstoned by `AppleLocalStore.tombstone()`. */
export function isAppleSourceRecordTombstoned(
  record: Pick<ContactSourceRecord, 'provenance'>
): boolean {
  const prov = record.provenance;
  return (
    !!prov &&
    typeof prov === 'object' &&
    (prov as Record<string, unknown>).deleted === true
  );
}

/**
 * Content-hash-derived opaque version stamp (never a wall-clock timestamp,
 * NFR-AR3): deterministic, and changes exactly when the payload's normalized
 * content changes -- immune to same-millisecond write collisions a
 * `Date.now()`-based version would suffer under fast/batched writes.
 */
function versionOf(payload: RawRecord): string {
  return contentHash(payload);
}

/** Maps a raw DB record to the engine's `LocalRecord` shape, or `null` when
 * it carries no usable payload / no remote_id (defensive -- never thrown). */
function toLocalRecord(record: ContactSourceRecord): LocalRecord | null {
  if (!record.remoteId) return null;
  if (!record.payload || typeof record.payload !== 'object') return null;
  const payload = record.payload as RawRecord;
  return {
    ident: record.remoteId,
    version: versionOf(payload),
    payload,
  };
}

export class AppleLocalStore implements LocalStore {
  constructor(
    private readonly sourceRecordRepo: ContactSourceRecordRepository,
    private readonly entityResolver: AppleEntityResolver,
    /**
     * Apple has a single address book, so the source is the bare connector
     * name. A multi-account provider qualifies it (`outlook:<accountId>`).
     */
    public readonly source: string = APPLE_SOURCE_CONNECTOR,
    /**
     * DW-302: when given, every entity id `write` writes to and every id
     * `tombstone` changes is added here, so the composition can re-key the
     * EXISTING contacts among them after the run (the ids the resolver just
     * created are subtracted there — they get the duplicate check instead).
     */
    private readonly touchedEntityIds?: Set<string>
  ) {}

  list(): LocalRecord[] {
    return this.sourceRecordRepo
      .getBySource(this.source)
      .filter((record) => !isAppleSourceRecordTombstoned(record))
      .map(toLocalRecord)
      .filter((record): record is LocalRecord => record !== null);
  }

  read(ident: string): LocalRecord | undefined {
    const record = this.sourceRecordRepo.getBySourceRemoteId(
      this.source,
      ident
    );
    if (!record || isAppleSourceRecordTombstoned(record)) return undefined;
    return toLocalRecord(record) ?? undefined;
  }

  async write(input: {
    ident: string;
    payload: RawRecord;
  }): Promise<LocalRecord> {
    const existing = this.sourceRecordRepo.getBySourceRemoteId(
      this.source,
      input.ident
    );
    const entityId =
      existing?.entityId ??
      (await this.entityResolver.resolveEntityId(input.ident, input.payload));
    const observedAt = Date.now();

    const record: ContactSourceRecordInput = {
      entityId,
      connector: APPLE_SOURCE_CONNECTOR,
      source: this.source,
      remoteId: input.ident,
      // Full replace, never `{...incoming, ...existing}` -- this row is
      // solely the `apple` connector's own last-observed payload.
      payload: input.payload,
      provenance: {
        source: APPLE_SOURCE_CONNECTOR,
        method: 'sync-engine',
        observed_at: observedAt,
      },
      observedAt,
    };
    this.sourceRecordRepo.upsert(record, APPLE_SOURCE_CONNECTOR);
    this.touchedEntityIds?.add(entityId);

    return {
      ident: input.ident,
      version: versionOf(input.payload),
      payload: input.payload,
    };
  }

  async tombstone(ident: string): Promise<void> {
    const existing = this.sourceRecordRepo.getBySourceRemoteId(
      this.source,
      ident
    );
    if (!existing) return; // nothing to tombstone -- never fabricate a row
    if (!isAppleSourceRecordTombstoned(existing)) {
      this.touchedEntityIds?.add(existing.entityId);
    }

    const observedAt = Date.now();
    const priorProvenance =
      existing.provenance && typeof existing.provenance === 'object'
        ? (existing.provenance as Record<string, unknown>)
        : {};

    // Re-upsert the SAME row (never delete it): keeps the last-known payload
    // for audit/history, marks `deleted: true` in provenance so
    // `list()`/`read()` treat it as absent to the engine.
    this.sourceRecordRepo.upsert(
      {
        entityId: existing.entityId,
        connector: APPLE_SOURCE_CONNECTOR,
        source: this.source,
        remoteId: ident,
        payload: existing.payload,
        provenance: {
          ...priorProvenance,
          source: APPLE_SOURCE_CONNECTOR,
          method: 'sync-engine-tombstone',
          observed_at: observedAt,
          deleted: true,
        },
        observedAt,
      },
      APPLE_SOURCE_CONNECTOR
    );
  }
}
