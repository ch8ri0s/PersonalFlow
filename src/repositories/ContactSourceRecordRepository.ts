// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import {
  isSourceConnector,
  type ContactSourceRecordRow,
  type SourceConnector,
} from '../types/merge-source';

/**
 * Thrown when a caller attempts to upsert a source record under a connector
 * other than the one it is scoped to write (Story 52.1 AC5). This keeps a
 * connector's sync loop from ever clobbering another connector's raw record
 * for the same entity.
 */
export class CrossConnectorWriteError extends Error {
  constructor(attempted: string, expected: SourceConnector) {
    super(
      `Cross-connector write rejected: attempted to write as '${attempted}' but caller is scoped to '${expected}'`
    );
    this.name = 'CrossConnectorWriteError';
  }
}

/**
 * Thrown when a source-record upsert would repoint an existing
 * `(source, remote_id)` row from one entity to a different entity
 * (Story 52.1 review — cross-entity reassignment). Silently overwriting
 * `entity_id` would orphan the original owner's only raw record and break the
 * epic invariant that a write from one source never overwrites what another
 * source/entity already knew. The upsert refuses instead of stealing the row.
 */
export class SourceRecordEntityConflictError extends Error {
  constructor(
    source: string,
    remoteId: string,
    existingEntityId: string,
    attemptedEntityId: string
  ) {
    super(
      `Source-record conflict: (${source}, ${remoteId}) is already owned by entity '${existingEntityId}'; refusing to repoint it to '${attemptedEntityId}'`
    );
    this.name = 'SourceRecordEntityConflictError';
  }
}

export interface ContactSourceRecordInput {
  entityId: string;
  connector: SourceConnector;
  /**
   * Sync scope — which delta stream owns this ident. Distinct from
   * `connector`, which is provenance and feeds survivorship priority.
   * Single-account providers use a bare name (`'apple'`); multi-account ones
   * qualify it (`'outlook:<accountId>'`).
   */
  source: string;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
}

export interface ContactSourceRecord {
  id: string;
  entityId: string;
  connector: SourceConnector;
  source: string;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
  createdAt: number;
  updatedAt: number;
}

export class ContactSourceRecordRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Insert or replace the raw record for (connector, remoteId). Rejects
   * writes whose connector does not match `expectedConnector` — the caller
   * (a connector's own sync/import path) must never write another
   * connector's row (AC5, AC3: non-mutation of other connectors' records).
   */
  upsert(
    record: ContactSourceRecordInput,
    expectedConnector: SourceConnector
  ): void {
    if (!isSourceConnector(record.connector)) {
      throw new CrossConnectorWriteError(record.connector, expectedConnector);
    }
    if (record.connector !== expectedConnector) {
      throw new CrossConnectorWriteError(record.connector, expectedConnector);
    }

    // Refuse to repoint an existing (connector, remote_id) row to a different
    // entity. The ON CONFLICT below intentionally re-writes payload/provenance
    // for the SAME entity (a re-capture), but must never steal the key from
    // another entity. A null remote_id can't collide (SQLite NULL != NULL), so
    // only the non-null case needs the guard. (Story 52.1 review)
    if (record.remoteId !== null) {
      const existingOwner = this.db
        .prepare(
          `SELECT entity_id FROM contact_source_records WHERE source = ? AND remote_id = ?`
        )
        .get(record.source, record.remoteId) as
        | { entity_id: string }
        | undefined;
      if (existingOwner && existingOwner.entity_id !== record.entityId) {
        throw new SourceRecordEntityConflictError(
          record.source,
          record.remoteId,
          existingOwner.entity_id,
          record.entityId
        );
      }
    }

    const now = Date.now();
    const id = randomUUID();

    const stmt = this.db.prepare(`
      INSERT INTO contact_source_records
        (id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, remote_id) DO UPDATE SET
        entity_id = excluded.entity_id,
        connector = excluded.connector,
        payload = excluded.payload,
        provenance = excluded.provenance,
        observed_at = excluded.observed_at,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      id,
      record.entityId,
      record.connector,
      record.source,
      record.remoteId,
      JSON.stringify(record.payload),
      JSON.stringify(record.provenance),
      record.observedAt,
      now,
      now
    );
  }

  getByEntity(entityId: string): ContactSourceRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE entity_id = ?
    `);
    const rows = stmt.all(entityId) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  /**
   * All raw records owned by a single connector, across every entity (Story
   * 53.5 Task 2 — `LocalStore.list()` needs a full per-connector listing to
   * reconcile against the engine's base snapshot; `getByEntity`/
   * `getByConnectorRemoteId` both require an identity the caller doesn't have
   * yet on a fresh sync). Purely additive: no existing method's behavior
   * changes.
   */
  getBySourceConnector(connector: SourceConnector): ContactSourceRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE connector = ?
    `);
    const rows = stmt.all(connector) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  /**
   * One raw record by (connector, remoteId) -- NO LONGER a unique lookup.
   * Before this branch `(connector, remote_id)` was the table's UNIQUE
   * constraint; the schema now enforces uniqueness on `(source, remote_id)`
   * instead (sync scope, not provenance), so once a single connector spans
   * more than one `source` (a multi-account provider), `.get()` here returns
   * an ARBITRARY matching row, not necessarily the one the caller means. It
   * is harmless today only because nothing yet writes `source !== connector`.
   * Four call sites are sync-scope reads that must migrate to
   * `getBySourceRemoteId` (or otherwise thread `source` through) before a
   * multi-account connector lands -- tracked as beads `PersonalFlow-b1f` and
   * `PersonalFlow-567`:
   *  - `plugins/apple-contacts/sync/composeAppleSyncEngine.ts`
   *    (`makeDefaultEntityResolver.resolveEntityId`)
   *  - `plugins/apple-contacts/sync/composeAppleSyncEngine.ts` (the
   *    "already known on Apple" write-back probe)
   *  - `services/kg/sync/ConflictResolutionService.ts`
   *    (`resolveTargetEntityId` -- it derives the connector from the
   *    conflict's `source` and then discards the source)
   *  - `plugins/linkedin/dma/LinkedInDmaSnapshotIngest.ts`
   *    (`upsertConnection`'s existing-record probe -- same shape as the
   *    Apple entity resolver: it maps a remote id to an entity id)
   * Deliberately left unchanged here -- migrating those call sites is
   * out of scope for this fix.
   *
   * RELATED LOOSENING, same root cause: `upsert`'s `ON CONFLICT(source,
   * remote_id)` now also sets `connector = excluded.connector`. While
   * `connector` was part of the conflict key it could not change; it can
   * now, so a re-capture may rewrite an existing row's PROVENANCE -- which
   * feeds survivorship priority. Unreachable today: `CrossConnectorWriteError`
   * confines every caller to its own connector, and `source` is derived from
   * it, so no two connectors can collide on one `(source, remote_id)`. It
   * becomes reachable the moment a provider's `source` stops being its
   * connector name. Audit it together with the four call sites above.
   */
  getByConnectorRemoteId(
    connector: SourceConnector,
    remoteId: string
  ): ContactSourceRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE connector = ? AND remote_id = ?
    `);
    const row = stmt.get(connector, remoteId) as
      | ContactSourceRecordRow
      | undefined;
    return row ? this.toRecord(row) : null;
  }

  /**
   * All raw records for one SYNC SOURCE (Story 54.0 AC7). This is the sync
   * view — `LocalStore.list()` reconciles against exactly this set. Distinct
   * from `getBySourceConnector`, which is the PROVENANCE view and deliberately
   * spans every source belonging to a connector.
   */
  getBySource(source: string): ContactSourceRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE source = ?
    `);
    const rows = stmt.all(source) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  /** One raw record by (source, remoteId) — the sync-scoped identity key. */
  getBySourceRemoteId(
    source: string,
    remoteId: string
  ): ContactSourceRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE source = ? AND remote_id = ?
    `);
    const row = stmt.get(source, remoteId) as
      | ContactSourceRecordRow
      | undefined;
    return row ? this.toRecord(row) : null;
  }

  deleteByEntity(entityId: string): void {
    const stmt = this.db.prepare(
      `DELETE FROM contact_source_records WHERE entity_id = ?`
    );
    stmt.run(entityId);
  }

  /**
   * Bulk-delete every raw record owned by a single connector, across every
   * entity (Story 53.6 Patch F/AC6). Reset/disconnect must clear ALL
   * connector-owned engine state, not just the legacy `apple_sync_state`
   * rows, or "reset" doesn't actually reset post-cutover state and the next
   * engine run resurrects/mis-keys contacts.
   */
  deleteBySourceConnector(connector: SourceConnector): void {
    const stmt = this.db.prepare(
      `DELETE FROM contact_source_records WHERE connector = ?`
    );
    stmt.run(connector);
  }

  private toRecord(row: ContactSourceRecordRow): ContactSourceRecord {
    return {
      id: row.id,
      entityId: row.entity_id,
      connector: row.connector,
      source: row.source,
      remoteId: row.remote_id,
      payload: safeJsonParse(row.payload),
      provenance: safeJsonParse(row.provenance),
      observedAt: row.observed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

/**
 * Parse a stored JSON column defensively — a malformed value (from a future
 * direct-SQL write, migration, or manual DB edit) returns `null` instead of
 * throwing out of a read method. (Story 52.1 review)
 */
function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
