// SPDX-License-Identifier: EUPL-1.2
/**
 * SourceCursorRepository
 *
 * CRUD for the source_cursors table — tracks sync state per source/account.
 * Generalizes Apple's dedicated sync_state table for new integrations
 * (Google Calendar, Gmail, LinkedIn).
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface SourceCursor {
  source: string;
  source_account: string;
  cursor_type: string;
  cursor_value: string | null;
  last_synced: string | null;
  hlc_at_sync: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface SourceCursorKey {
  source: string;
  source_account: string;
  cursor_type: string;
}

export class SourceCursorRepository {
  private db: IDatabaseAccess;

  constructor(db: IDatabaseAccess) {
    this.db = db;
  }

  get(key: SourceCursorKey): SourceCursor | null {
    const sql = `
      SELECT * FROM source_cursors
      WHERE source = ? AND source_account = ? AND cursor_type = ?
    `;

    const row = this.db
      .prepare(sql)
      .get(key.source, key.source_account, key.cursor_type) as
      | (Omit<SourceCursor, 'metadata'> & { metadata: string | null })
      | undefined;

    if (!row) return null;

    return {
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
    };
  }

  upsert(cursor: Omit<SourceCursor, 'created_at' | 'updated_at'>): void {
    const sql = `
      INSERT INTO source_cursors (
        source, source_account, cursor_type,
        cursor_value, last_synced, hlc_at_sync, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(source, source_account, cursor_type) DO UPDATE SET
        cursor_value = excluded.cursor_value,
        last_synced = excluded.last_synced,
        hlc_at_sync = excluded.hlc_at_sync,
        metadata = excluded.metadata,
        updated_at = CURRENT_TIMESTAMP
    `;

    this.db
      .prepare(sql)
      .run(
        cursor.source,
        cursor.source_account,
        cursor.cursor_type,
        cursor.cursor_value,
        cursor.last_synced,
        cursor.hlc_at_sync,
        cursor.metadata ? JSON.stringify(cursor.metadata) : null
      );
  }

  listBySource(source: string): SourceCursor[] {
    const sql = `
      SELECT * FROM source_cursors
      WHERE source = ?
      ORDER BY last_synced DESC
    `;

    const rows = this.db.prepare(sql).all(source) as Array<
      Omit<SourceCursor, 'metadata'> & { metadata: string | null }
    >;

    return rows.map((row) => ({
      ...row,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
    }));
  }

  delete(key: SourceCursorKey): void {
    const sql = `
      DELETE FROM source_cursors
      WHERE source = ? AND source_account = ? AND cursor_type = ?
    `;

    this.db.prepare(sql).run(key.source, key.source_account, key.cursor_type);
  }
}
