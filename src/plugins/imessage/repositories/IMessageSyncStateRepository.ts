// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageSyncStateRepository — data access for the imessage_sync_state table.
 *
 * Mirrors AppleSyncStateRepository (ADR-003): operational discovery metadata
 * lives in a dedicated table, not the Knowledge Graph. Each row maps one
 * iMessage handle to its discovery lifecycle ('new' | 'imported' | 'ignored'),
 * the contact it resolved to (if any), and the incremental cursor
 * (`last_seen_rowid`) used to fetch only newer conversations next sync.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';
import type {
  IMessageHandleStatus,
  IMessageSyncState,
  IMessageSyncStateUpsert,
} from '../types/IMessage.types';

export class IMessageSyncStateRepository {
  constructor(private db: IDatabaseAccess) {}

  /** Find discovery state for a raw handle, or null. */
  findByHandle(handle: string): IMessageSyncState | null {
    const row = this.db
      .prepare('SELECT * FROM imessage_sync_state WHERE handle = ? LIMIT 1')
      .get(handle);
    return row ? this.rowToState(row) : null;
  }

  /** Find discovery state by internal id, or null. */
  findById(id: string): IMessageSyncState | null {
    const row = this.db
      .prepare('SELECT * FROM imessage_sync_state WHERE id = ? LIMIT 1')
      .get(id);
    return row ? this.rowToState(row) : null;
  }

  /** List discovery states, optionally filtered by status, newest activity first. */
  listByStatus(status?: IMessageHandleStatus): IMessageSyncState[] {
    const rows = status
      ? this.db
          .prepare(
            `SELECT * FROM imessage_sync_state WHERE status = ?
             ORDER BY last_message_at DESC, updated_at DESC`
          )
          .all(status)
      : this.db
          .prepare(
            `SELECT * FROM imessage_sync_state
             ORDER BY last_message_at DESC, updated_at DESC`
          )
          .all();
    return (rows as unknown[]).map((r) => this.rowToState(r));
  }

  /**
   * The highest `last_seen_rowid` across all handles — the cursor a full sync
   * starts from so already-processed messages are skipped. Returns 0 when empty.
   */
  getMaxSeenRowId(): number {
    const row = this.db
      .prepare('SELECT MAX(last_seen_rowid) AS maxRowId FROM imessage_sync_state')
      .get() as { maxRowId: number | null } | undefined;
    return row?.maxRowId ?? 0;
  }

  /**
   * Insert or update a handle's discovery state. Keyed on the unique `handle`
   * column so a handle seen across multiple syncs updates in place.
   */
  upsert(state: IMessageSyncStateUpsert): void {
    const sql = `
      INSERT INTO imessage_sync_state
        (id, handle, normalized_identifier, identifier_kind, display_name,
         contact_id, last_seen_rowid, message_count, last_message_at, status,
         last_synced, metadata, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(handle) DO UPDATE SET
        normalized_identifier = excluded.normalized_identifier,
        identifier_kind       = excluded.identifier_kind,
        display_name          = excluded.display_name,
        contact_id            = excluded.contact_id,
        last_seen_rowid       = excluded.last_seen_rowid,
        message_count         = excluded.message_count,
        last_message_at       = excluded.last_message_at,
        status                = excluded.status,
        last_synced           = CURRENT_TIMESTAMP,
        metadata              = excluded.metadata,
        updated_at            = CURRENT_TIMESTAMP
    `;
    this.db
      .prepare(sql)
      .run(
        state.id,
        state.handle,
        state.normalized_identifier,
        state.identifier_kind,
        state.display_name ?? null,
        state.contact_id ?? null,
        state.last_seen_rowid,
        state.message_count,
        state.last_message_at ?? null,
        state.status,
        state.metadata ? JSON.stringify(state.metadata) : null
      );
  }

  /** Mark a handle imported and link it to the created/matched contact. */
  markImported(id: string, contactId: string): void {
    this.db
      .prepare(
        `UPDATE imessage_sync_state
            SET status = 'imported', contact_id = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`
      )
      .run(contactId, id);
    logger.info('iMessage handle imported', { id, contactId });
  }

  /** Mark a handle ignored so it stays suppressed on future syncs. */
  markIgnored(id: string): void {
    this.db
      .prepare(
        `UPDATE imessage_sync_state
            SET status = 'ignored', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`
      )
      .run(id);
    logger.info('iMessage handle ignored', { id });
  }

  /** Delete a single discovery state by id. */
  delete(id: string): void {
    this.db.prepare('DELETE FROM imessage_sync_state WHERE id = ?').run(id);
  }

  /** Count rows grouped by discovery status. */
  getStats(): { total: number; new: number; imported: number; ignored: number } {
    const row = this.db
      .prepare(
        `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS newCount,
            SUM(CASE WHEN status = 'imported' THEN 1 ELSE 0 END) AS importedCount,
            SUM(CASE WHEN status = 'ignored' THEN 1 ELSE 0 END) AS ignoredCount
          FROM imessage_sync_state`
      )
      .get() as {
      total: number;
      newCount: number | null;
      importedCount: number | null;
      ignoredCount: number | null;
    };
    return {
      total: row.total ?? 0,
      new: row.newCount ?? 0,
      imported: row.importedCount ?? 0,
      ignored: row.ignoredCount ?? 0,
    };
  }

  private rowToState(row: any): IMessageSyncState {
    return {
      id: row.id,
      handle: row.handle,
      normalized_identifier: row.normalized_identifier,
      identifier_kind: row.identifier_kind,
      display_name: row.display_name ?? null,
      contact_id: row.contact_id ?? null,
      last_seen_rowid: row.last_seen_rowid ?? 0,
      message_count: row.message_count ?? 0,
      last_message_at: row.last_message_at ?? null,
      status: row.status,
      last_synced: row.last_synced,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }
}
