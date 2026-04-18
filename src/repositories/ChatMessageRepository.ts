// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatMessageRepository - Persists chat messages for session history
 *
 * Stores user/assistant/preview messages per session_id so the chat
 * panel can be closed and reopened without losing conversation.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import { BaseRepository } from './BaseRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

/** Row shape matching the chat_messages table */
export interface ChatMessageRow {
  id: string;
  session_id: string;
  /**
   * P-19: owner of the message. NULL for rows written before this
   * column landed (back-compat). Callers must scope reads/writes by
   * user_id; the handler treats NULL as "legacy, matches any user" so
   * existing rows aren't orphaned.
   */
  user_id?: string | null;
  type: string;
  content: string;
  created_at: string;
  confirmed_entity_ids?: string | null;
  is_current: number;
}

export class ChatMessageRepository extends BaseRepository<ChatMessageRow> {
  constructor(db: IDatabaseAccess) {
    super(db, 'chat_messages');
  }

  /**
   * Persist a single chat message row. user_id is optional on the type
   * for back-compat but callers SHOULD always supply it — rows without
   * a user_id cannot be reliably scoped on load.
   */
  async saveMessage(message: ChatMessageRow): Promise<void> {
    const sql = `
      INSERT INTO chat_messages (id, session_id, user_id, type, content, created_at, confirmed_entity_ids, is_current)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    this.executeStatement(sql, [
      message.id,
      message.session_id,
      message.user_id ?? null,
      message.type,
      message.content,
      message.created_at,
      message.confirmed_entity_ids ?? null,
      message.is_current ?? 1,
    ]);
  }

  /**
   * Retrieve messages for a given session, ordered by creation time.
   *
   * P-19: when userId is supplied, the query also matches rows whose
   * user_id is NULL (pre-migration legacy rows) — so existing content
   * isn't hidden from current users after the upgrade. Rows written
   * under a different user_id are never returned.
   */
  async getSessionMessages(
    sessionId: string,
    userId: string | null = null,
    limit = 200
  ): Promise<ChatMessageRow[]> {
    const params: unknown[] = [sessionId];
    let ownershipClause = '';
    if (userId !== null) {
      ownershipClause = ' AND (user_id = ? OR user_id IS NULL)';
      params.push(userId);
    }
    params.push(limit);

    const sql = `
      SELECT id, session_id, user_id, type, content, created_at, confirmed_entity_ids, is_current
      FROM chat_messages
      WHERE session_id = ? AND is_current = 1${ownershipClause}
      ORDER BY created_at ASC, id ASC
      LIMIT ?
    `;
    return this.executeQuery<ChatMessageRow>(sql, params);
  }

  /**
   * Get the most recent session_id (by latest message created_at),
   * scoped to the given user (or global if userId is null).
   */
  async getLatestSessionId(
    userId: string | null = null
  ): Promise<string | null> {
    const params: unknown[] = [];
    let ownershipClause = '';
    if (userId !== null) {
      ownershipClause = ' AND (user_id = ? OR user_id IS NULL)';
      params.push(userId);
    }
    const sql = `
      SELECT session_id
      FROM chat_messages
      WHERE is_current = 1${ownershipClause}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ session_id: string }>(sql, params);
    return row?.session_id ?? null;
  }

  /**
   * P-19: explicitly check whether a session "belongs to" a given user.
   * A session is considered owned if at least one of its messages has
   * matching user_id. NULL user_id rows are treated as legacy /
   * compatible with any user (single-user installs pre-P-19).
   *
   * Returns:
   *   - 'owned'   — at least one row with the given user_id
   *   - 'legacy'  — only NULL user_id rows (pre-migration) exist
   *   - 'other'   — rows exist but all belong to different user_ids
   *   - 'none'    — no rows match this session at all
   */
  async sessionOwnership(
    sessionId: string,
    userId: string
  ): Promise<'owned' | 'legacy' | 'other' | 'none'> {
    const row = this.executeQueryOne<{
      total: number;
      mine: number;
      legacy: number;
    }>(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS mine,
         SUM(CASE WHEN user_id IS NULL THEN 1 ELSE 0 END) AS legacy
       FROM chat_messages
       WHERE session_id = ? AND is_current = 1`,
      [userId, sessionId]
    );
    if (!row || row.total === 0) return 'none';
    if (row.mine > 0) return 'owned';
    if (row.legacy === row.total) return 'legacy';
    return 'other';
  }

  /**
   * Prune old sessions, keeping only the most recent N sessions.
   */
  async pruneOldSessions(keepCount = 10): Promise<void> {
    // Find distinct session_ids ordered by their latest message
    const sessionsSql = `
      SELECT session_id, MAX(created_at) as latest
      FROM chat_messages
      WHERE is_current = 1
      GROUP BY session_id
      ORDER BY latest DESC
    `;
    const sessions = this.executeQuery<{
      session_id: string;
      latest: string;
    }>(sessionsSql);

    if (sessions.length <= keepCount) {
      return;
    }

    // Mark messages from old sessions as soft-deleted
    const sessionsToRemove = sessions.slice(keepCount);
    for (const session of sessionsToRemove) {
      const updateSql = `
        UPDATE chat_messages SET is_current = 0 WHERE session_id = ?
      `;
      this.executeStatement(updateSql, [session.session_id]);
    }
  }

  // ── Abstract method stubs (required by BaseRepository) ─────────────────

  async create(data: Partial<ChatMessageRow>): Promise<ChatMessageRow> {
    const row: ChatMessageRow = {
      id: data.id ?? '',
      session_id: data.session_id ?? '',
      user_id: data.user_id ?? null,
      type: data.type ?? 'assistant',
      content: data.content ?? '',
      created_at: data.created_at ?? new Date().toISOString(),
      confirmed_entity_ids: data.confirmed_entity_ids ?? null,
      is_current: data.is_current ?? 1,
    };
    await this.saveMessage(row);
    return row;
  }

  async createMany(data: Partial<ChatMessageRow>[]): Promise<ChatMessageRow[]> {
    const results: ChatMessageRow[] = [];
    for (const d of data) {
      results.push(await this.create(d));
    }
    return results;
  }

  async findById(id: string): Promise<ChatMessageRow | null> {
    return this.executeQueryOne<ChatMessageRow>(
      `SELECT * FROM chat_messages WHERE id = ?`,
      [id]
    );
  }

  async findByIds(ids: string[]): Promise<ChatMessageRow[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.executeQuery<ChatMessageRow>(
      `SELECT * FROM chat_messages WHERE id IN (${placeholders})`,
      ids
    );
  }

  async update(
    id: string,
    data: Partial<ChatMessageRow>
  ): Promise<ChatMessageRow | null> {
    const fields = Object.keys(data).filter((k) => k !== 'id');
    if (fields.length === 0) return this.findById(id);
    const setClause = fields.map((f) => `${f} = ?`).join(', ');
    const params = fields.map((f) => (data as Record<string, any>)[f] ?? null);
    params.push(id);
    this.executeStatement(
      `UPDATE chat_messages SET ${setClause} WHERE id = ?`,
      params
    );
    return this.findById(id);
  }

  async delete(id: string): Promise<boolean> {
    const result = this.executeStatement(
      `DELETE FROM chat_messages WHERE id = ?`,
      [id]
    );
    return result.changes > 0;
  }
}
