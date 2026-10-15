// SPDX-License-Identifier: EUPL-1.2
/**
 * SourceRecordLocalStore — the engine's `LocalStore` over the raw
 * source-record layer (Story 52.1), for any connector that syncs through the
 * host-composed contact sync (Story 54.2).
 *
 * The provider-neutral twin of the Apple plugin's `AppleLocalStore`: same
 * model, but the provenance `connector` and the sync `source` are both
 * constructor inputs, so one class serves every multi-account provider
 * (`outlook:<account id>` today).
 *
 *  - Scope: every read and write is keyed by `(source, remote_id)` — the
 *    store sees exactly one delta stream (Story 54.0 AC6/AC7).
 *  - Version: `contentHash(payload)` — deterministic, never a wall clock
 *    (NFR-AR3).
 *  - A write fully replaces the connector's own last-observed payload; it is
 *    never spread over a merged contact.
 *  - A tombstone re-upserts the SAME row with `provenance.deleted = true`,
 *    keeping the last-known payload. It never deletes the row.
 *
 * @module services/kg/integrations/contactSync/SourceRecordLocalStore
 */

import type {
  LocalRecord,
  LocalStore,
  RawRecord,
} from '../../sync/SyncConnector.types';
import { contentHash } from '../../sync/contentHash';
import type {
  ContactSourceRecord,
  ContactSourceRecordRepository,
} from '../../../../repositories/ContactSourceRecordRepository';
import type { SourceConnector } from '../../../../types/merge-source';

/**
 * Resolves the KG entity a remote ident's raw record hangs off — creating the
 * contact on first sight. Injected so the store stays testable without the
 * real contact workflow.
 */
export interface ContactSyncEntityResolver {
  resolveEntityId(ident: string, payload: RawRecord): Promise<string>;
}

/** The repository slice the store reads and writes. */
export type SourceRecordLocalStoreRepo = Pick<
  ContactSourceRecordRepository,
  'getBySource' | 'getBySourceRemoteId' | 'upsert'
>;

export interface SourceRecordLocalStoreDeps {
  sourceRecordRepo: SourceRecordLocalStoreRepo;
  entityResolver: ContactSyncEntityResolver;
  /** Provenance written on every row (feeds survivorship priority). */
  connector: SourceConnector;
  /** Sync scope — exactly one delta stream (e.g. `outlook:<account id>`). */
  source: string;
  /** Observation clock (provenance only, never a sync decision). */
  now?: () => number;
}

/** True when a raw record was tombstoned by a sync engine. */
export function isSourceRecordTombstoned(
  record: Pick<ContactSourceRecord, 'provenance'>
): boolean {
  const prov = record.provenance;
  return (
    !!prov &&
    typeof prov === 'object' &&
    (prov as Record<string, unknown>).deleted === true
  );
}

function toLocalRecord(record: ContactSourceRecord): LocalRecord | null {
  if (!record.remoteId) return null;
  if (!record.payload || typeof record.payload !== 'object') return null;
  const payload = record.payload as RawRecord;
  return { ident: record.remoteId, version: contentHash(payload), payload };
}

export class SourceRecordLocalStore implements LocalStore {
  readonly source: string;
  private readonly repo: SourceRecordLocalStoreRepo;
  private readonly resolver: ContactSyncEntityResolver;
  private readonly connector: SourceConnector;
  private readonly now: () => number;

  constructor(deps: SourceRecordLocalStoreDeps) {
    this.repo = deps.sourceRecordRepo;
    this.resolver = deps.entityResolver;
    this.connector = deps.connector;
    this.source = deps.source;
    this.now = deps.now ?? Date.now;
  }

  list(): LocalRecord[] {
    return this.repo
      .getBySource(this.source)
      .filter((record) => !isSourceRecordTombstoned(record))
      .map(toLocalRecord)
      .filter((record): record is LocalRecord => record !== null);
  }

  read(ident: string): LocalRecord | undefined {
    const record = this.repo.getBySourceRemoteId(this.source, ident);
    if (!record || isSourceRecordTombstoned(record)) return undefined;
    return toLocalRecord(record) ?? undefined;
  }

  async write(input: {
    ident: string;
    payload: RawRecord;
  }): Promise<LocalRecord> {
    const existing = this.repo.getBySourceRemoteId(this.source, input.ident);
    const entityId =
      existing?.entityId ??
      (await this.resolver.resolveEntityId(input.ident, input.payload));
    const observedAt = this.now();

    this.repo.upsert(
      {
        entityId,
        connector: this.connector,
        source: this.source,
        remoteId: input.ident,
        // Full replace: this row is solely this connector's own payload.
        payload: input.payload,
        provenance: {
          source: this.connector,
          method: 'sync-engine',
          observed_at: observedAt,
        },
        observedAt,
      },
      this.connector
    );

    return {
      ident: input.ident,
      version: contentHash(input.payload),
      payload: input.payload,
    };
  }

  async tombstone(ident: string): Promise<void> {
    const existing = this.repo.getBySourceRemoteId(this.source, ident);
    if (!existing) return; // never fabricate a row

    const observedAt = this.now();
    const priorProvenance =
      existing.provenance && typeof existing.provenance === 'object'
        ? (existing.provenance as Record<string, unknown>)
        : {};

    this.repo.upsert(
      {
        entityId: existing.entityId,
        connector: this.connector,
        source: this.source,
        remoteId: ident,
        payload: existing.payload,
        provenance: {
          ...priorProvenance,
          source: this.connector,
          method: 'sync-engine-tombstone',
          observed_at: observedAt,
          deleted: true,
        },
        observedAt,
      },
      this.connector
    );
  }
}
