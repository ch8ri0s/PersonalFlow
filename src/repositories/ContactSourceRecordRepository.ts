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
 * `(connector, remote_id)` row from one entity to a different entity
 * (Story 52.1 review — cross-entity reassignment). Silently overwriting
 * `entity_id` would orphan the original owner's only raw record and break the
 * epic invariant that a write from one source never overwrites what another
 * source/entity already knew. The upsert refuses instead of stealing the row.
 */
export class SourceRecordEntityConflictError extends Error {
  constructor(
    connector: string,
    remoteId: string,
    existingEntityId: string,
    attemptedEntityId: string
  ) {
    super(
      `Source-record conflict: (${connector}, ${remoteId}) is already owned by entity '${existingEntityId}'; refusing to repoint it to '${attemptedEntityId}'`
    );
    this.name = 'SourceRecordEntityConflictError';
  }
}

export interface ContactSourceRecordInput {
  entityId: string;
  connector: SourceConnector;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
}

export interface ContactSourceRecord {
  id: string;
  entityId: string;
  connector: SourceConnector;
  remoteId: string | null;
  payload: unknown;
  provenance: unknown;
  observedAt: number;
  createdAt: number;
  updatedAt: number;
}

/**
 * `provenance` recovered to a JSON object. SQLite's json_set/json_extract
 * raise `SqliteError: malformed JSON` on an invalid value, and silently
 * no-op on a valid-but-non-object one, so every write that stamps a key
 * onto this column must go through this guard.
 */
const PROVENANCE_OBJECT = `CASE
  WHEN json_valid(provenance) AND json_type(provenance) = 'object'
  THEN provenance ELSE '{}' END`;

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
          `SELECT entity_id FROM contact_source_records WHERE connector = ? AND remote_id = ?`
        )
        .get(record.connector, record.remoteId) as
        | { entity_id: string }
        | undefined;
      if (existingOwner && existingOwner.entity_id !== record.entityId) {
        throw new SourceRecordEntityConflictError(
          record.connector,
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
        (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(connector, remote_id) DO UPDATE SET
        entity_id = excluded.entity_id,
        payload = excluded.payload,
        provenance = excluded.provenance,
        observed_at = excluded.observed_at,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      id,
      record.entityId,
      record.connector,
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
      SELECT id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at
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
      SELECT id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE connector = ?
    `);
    const rows = stmt.all(connector) as ContactSourceRecordRow[];
    return rows.map((row) => this.toRecord(row));
  }

  getByConnectorRemoteId(
    connector: SourceConnector,
    remoteId: string
  ): ContactSourceRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at
      FROM contact_source_records
      WHERE connector = ? AND remote_id = ?
    `);
    const row = stmt.get(connector, remoteId) as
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
   * Move every raw record from one entity onto another (merge survivorship).
   *
   * `upsert()` refuses cross-entity reassignment of a `(connector, remote_id)`
   * key so a sync loop cannot steal another contact's Apple/LinkedIn row.
   * Merge is the explicit exception: the loser is about to be soft-deleted,
   * and the representative must keep the live connector link. Without this,
   * Apple write-back still sees the loser's `apple` row on `deleted` and the
   * engine `DELETE_REMOTE`s the user's address-book card.
   */
  reassignEntityId(fromEntityId: string, toEntityId: string): number {
    if (fromEntityId === toEntityId) return 0;
    // Push fromEntityId onto a `provenance.reassigned_from` STACK so undo can
    // move only these rows back. A stack, not a scalar: merging A into B and
    // then B into C must leave both hops recorded, or undoing them LIFO
    // strands A's Apple card on B.
    //
    // `provenance` is connector-owned and only loosely typed (`unknown` on the
    // input), so it may be malformed, null, or a non-object — and SQLite's
    // json_* functions RAISE on malformed input rather than returning NULL.
    // Without PROVENANCE_OBJECT one such row would abort the whole merge
    // transaction. Recovering to '{}' keeps the stamp writable; nothing is
    // lost, since safeJsonParse already reads those values back as null.
    //
    // The UNIQUE(source, remote_id) key is untouched by an entity_id-only
    // update, so neither this nor the restore below can collide.
    const stmt = this.db.prepare(
      `UPDATE contact_source_records
       SET entity_id = ?,
           provenance = json_insert(
             json_set(${PROVENANCE_OBJECT}, '$.reassigned_from',
               CASE WHEN json_valid(provenance)
                     AND json_type(provenance, '$.reassigned_from') = 'array'
                    THEN json_extract(provenance, '$.reassigned_from')
                    ELSE json_array() END),
             '$.reassigned_from[#]', ?),
           updated_at = ?
       WHERE entity_id = ?`
    );
    const result = stmt.run(
      toEntityId,
      fromEntityId,
      Date.now(),
      fromEntityId
    ) as {
      changes?: number;
    };
    return result.changes ?? 0;
  }

  /**
   * Inverse of {@link reassignEntityId}: pop rows whose most recent
   * `provenance.reassigned_from` entry is `originalEntityId` back onto that
   * entity. Matching only the top of the stack keeps undo LIFO — undoing the
   * newer of two chained merges must not claim the older merge's rows.
   *
   * Rows whose provenance was later overwritten (a post-merge connector
   * upsert) are left on the survivor — undo still restores the KG entity.
   * `json_valid` keeps a malformed sibling row on the survivor from raising
   * out of the undo transaction.
   */
  restoreReassignedEntityId(
    currentEntityId: string,
    originalEntityId: string
  ): number {
    if (currentEntityId === originalEntityId) return 0;
    const stmt = this.db.prepare(
      `UPDATE contact_source_records
       SET entity_id = ?,
           provenance = CASE
             WHEN json_array_length(provenance, '$.reassigned_from') <= 1
               THEN json_remove(provenance, '$.reassigned_from')
             ELSE json_remove(provenance, '$.reassigned_from[#-1]')
           END,
           updated_at = ?
       WHERE entity_id = ?
         AND json_valid(provenance)
         AND json_extract(provenance, '$.reassigned_from[#-1]') = ?`
    );
    const result = stmt.run(
      originalEntityId,
      Date.now(),
      currentEntityId,
      originalEntityId
    ) as {
      changes?: number;
    };
    return result.changes ?? 0;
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
