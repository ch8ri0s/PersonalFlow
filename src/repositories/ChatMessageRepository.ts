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
   * Persist a single chat message row.
   */
  async saveMessage(message: ChatMessageRow): Promise<void> {
    const sql = `
      INSERT INTO chat_messages (id, session_id, type, content, created_at, confirmed_entity_ids, is_current)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    this.executeStatement(sql, [
      message.id,
      message.session_id,
      message.type,
      message.content,
      message.created_at,
      message.confirmed_entity_ids ?? null,
      message.is_current ?? 1,
    ]);
  }

  /**
   * Retrieve messages for a given session, ordered by creation time.
   */
  async getSessionMessages(
    sessionId: string,
    limit = 200
  ): Promise<ChatMessageRow[]> {
    const sql = `
      SELECT id, session_id, type, content, created_at, confirmed_entity_ids, is_current
      FROM chat_messages
      WHERE session_id = ? AND is_current = 1
      ORDER BY created_at ASC
      LIMIT ?
    `;
    return this.executeQuery<ChatMessageRow>(sql, [sessionId, limit]);
  }

  /**
   * Get the most recent session_id (by latest message created_at).
   */
  async getLatestSessionId(): Promise<string | null> {
    const sql = `
      SELECT session_id
      FROM chat_messages
      WHERE is_current = 1
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ session_id: string }>(sql);
    return row?.session_id ?? null;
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
