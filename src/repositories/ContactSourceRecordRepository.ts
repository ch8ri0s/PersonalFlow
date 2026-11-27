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

/**
 * `provenance` recovered to a JSON object. SQLite's json_set/json_extract
 * raise `SqliteError: malformed JSON` on an invalid value, and silently
 * no-op on a valid-but-non-object one, so every write that stamps a key
 * onto this column must go through this guard.
 */
const PROVENANCE_OBJECT = `CASE
  WHEN json_valid(provenance) AND json_type(provenance) = 'object'
  THEN provenance ELSE '{}' END`;

/** A row not tombstoned by a sync engine (`provenance.deleted` not true). */
const NOT_TOMBSTONED = `NOT (json_valid(provenance)
  AND json_type(provenance) = 'object'
  AND json_extract(provenance, '$.deleted') IS 1)`;

/** Most entity ids bound in one `IN (...)` list by `getLiveByEntities`. */
const LIVE_RECORDS_CHUNK_SIZE = 500;

/**
 * Photo-pending rows of one source (bound parameter: the source). A live
 * record joined to its `sync_status` row whose `remote_version` (the
 * provider's change key) differs from the payload's `photo_change_key`.
 */
const PHOTO_PENDING_FROM = `FROM contact_source_records r
  JOIN sync_status s ON s.source = r.source AND s.ident = r.remote_id
  WHERE r.source = ?
    AND r.remote_id IS NOT NULL
    AND s.remote_version IS NOT NULL
    AND s.tombstoned_at IS NULL
    AND NOT (json_valid(r.provenance)
      AND json_type(r.provenance) = 'object'
      AND json_extract(r.provenance, '$.deleted') IS 1)
    AND (NOT json_valid(r.payload)
      OR json_type(r.payload) <> 'object'
      OR json_extract(r.payload, '$.photo_change_key') IS NOT s.remote_version)`;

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
        { entity_id: string } | undefined;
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
   * DW-339: the entity's raw records that no sync engine has tombstoned
   * (`provenance.deleted` not true). A deleted Apple card must not keep
   * feeding the contact's blocking keys, and (DW-348) must not decide the
   * dedup same-source and source-safety checks. DW-357: nor win a field of
   * the golden view — survivorship and provenance read live records too
   * (`AggregateRecomputeService`, `EntityProjectionService.applySurvivorship`,
   * `mergeSurvivorshipTap.pinReassignedSourceConflicts`,
   * `mergeProvenanceHelpers`, the manual-edit tap's field provenance and
   * `ContactWorkflowFacade.recordFieldProvenance`). `getByEntity` stays
   * unfiltered, tombstones included, for the Apple write-back and sync-state
   * paths and for `ConflictResolutionService` (which locates the record it
   * rewrites).
   */
  getLiveByEntity(entityId: string): ContactSourceRecord[] {
    return this.getLiveByEntities([entityId]);
  }

  /**
   * DW-300: {@link getLiveByEntity} for many entities, one query per chunk
   * of ids (the full dedup sweep reads a page of contacts at once).
   */
  getLiveByEntities(entityIds: readonly string[]): ContactSourceRecord[] {
    const records: ContactSourceRecord[] = [];
    for (let i = 0; i < entityIds.length; i += LIVE_RECORDS_CHUNK_SIZE) {
      const chunk = entityIds.slice(i, i + LIVE_RECORDS_CHUNK_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.db
        .prepare(
          `SELECT id, entity_id, connector, source, remote_id, payload, provenance, observed_at, created_at, updated_at
           FROM contact_source_records
           WHERE entity_id IN (${placeholders}) AND ${NOT_TOMBSTONED}
           ORDER BY entity_id, created_at, id`
        )
        .all(...chunk) as ContactSourceRecordRow[];
      for (const row of rows) records.push(this.toRecord(row));
    }
    return records;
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
   * multi-account connector lands -- tracked as `PersonalFlow-b1f` and
   * `PersonalFlow-567` (open issues in
   * `_bmad-output/implementation-artifacts/beads-archive.md`):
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
      ContactSourceRecordRow | undefined;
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
      ContactSourceRecordRow | undefined;
    return row ? this.toRecord(row) : null;
  }

  /** Live (non-tombstoned) raw records of one sync source (Story 54.3). */
  countLiveBySource(source: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM contact_source_records
         WHERE source = ? AND ${NOT_TOMBSTONED}`
      )
      .get(source) as { n: number } | undefined;
    return row?.n ?? 0;
  }

  /**
   * Set (or, for an `undefined` value, remove) top-level keys of one record's
   * payload, leaving every other key, the provenance and `observed_at`
   * untouched (Story 54.3 — photo fields that never reach change detection).
   * False when no such record exists.
   */
  setPayloadFields(
    source: string,
    remoteId: string,
    fields: Record<string, unknown>
  ): boolean {
    const existing = this.getBySourceRemoteId(source, remoteId);
    if (!existing) return false;
    const payload: Record<string, unknown> =
      existing.payload &&
      typeof existing.payload === 'object' &&
      !Array.isArray(existing.payload)
        ? { ...(existing.payload as Record<string, unknown>) }
        : {};
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) delete payload[key];
      else payload[key] = value;
    }
    this.db
      .prepare(
        `UPDATE contact_source_records SET payload = ?, updated_at = ?
         WHERE source = ? AND remote_id = ?`
      )
      .run(JSON.stringify(payload), Date.now(), source, remoteId);
    return true;
  }

  /**
   * Up to `limit` live records of `source` whose photo is pending (Story
   * 54.3): the engine has a `remote_version` for the ident and the payload's
   * `photo_change_key` differs from it (or is absent). The batch is drawn in
   * random order, so photos that keep failing (left pending) can never
   * monopolise every capped batch and starve the rest of the backlog.
   */
  listPhotoPending(
    source: string,
    limit: number
  ): Array<{ ident: string; change_key: string }> {
    return this.db
      .prepare(
        `SELECT r.remote_id AS ident, s.remote_version AS change_key
         ${PHOTO_PENDING_FROM}
         ORDER BY random()
         LIMIT ?`
      )
      .all(source, Math.max(0, Math.floor(limit))) as Array<{
      ident: string;
      change_key: string;
    }>;
  }

  /** How many records {@link listPhotoPending} would list without a limit. */
  countPhotoPending(source: string): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n ${PHOTO_PENDING_FROM}`)
      .get(source) as { n: number } | undefined;
    return row?.n ?? 0;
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
