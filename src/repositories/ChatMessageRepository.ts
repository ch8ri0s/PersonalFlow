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

/**
 * P-54: allowlist of columns that may be passed to `update()`. Blocks
 * SQL-injection via an attacker-controlled object-key that reaches the
 * repository. `id` is intentionally excluded (primary key).
 */
// `user_id` is intentionally excluded — ownership is immutable after
// insert, and allowing updates would let an attacker reassign another
// user's message to themselves (or vice versa) and defeat P-19 scoping.
// `id` is excluded because it is the primary key.
const UPDATABLE_COLUMNS: Set<keyof ChatMessageRow> = new Set([
  'session_id',
  'type',
  'content',
  'created_at',
  'confirmed_entity_ids',
  'is_current',
]);

export class ChatMessageRepository extends BaseRepository<ChatMessageRow> {
  constructor(db: IDatabaseAccess) {
    super(db, 'chat_messages');
  }

  /**
   * Persist a single chat message row.
   *
   * P-59 idempotency: uses `ON CONFLICT(id) DO UPDATE` so retries from
   * the renderer (network hiccup, offline recovery) can safely re-send
   * the same message without generating duplicates.
   *
   * P-19 (hardened post-review): the ON CONFLICT WHERE clause gates
   * updates by ownership so a caller that guesses an existing message
   * `id` can't clobber another user's row by replaying a save. NULL-
   * owner rows (legacy, pre-migration) are treated as re-assignable to
   * whatever user_id the incoming row carries — otherwise legacy rows
   * would be permanently unwriteable after the upgrade.
   *
   * Soft-delete resurrection guard: `is_current` only moves from 0→1
   * if the caller supplies `is_current=1` AND the existing row is not
   * already soft-deleted. Once deleted via `delete()`, a subsequent
   * `saveMessage` replay won't quietly bring it back — callers that
   * really want to restore a row must call `update()` explicitly.
   *
   * P-61: required fields (id, session_id, type, content) are validated
   * here so the handler layer can stay thin and the error is attributable
   * to the repository rather than a late SQLITE_CONSTRAINT surprise.
   */
  async saveMessage(message: ChatMessageRow): Promise<void> {
    if (!message.id) throw new Error('ChatMessageRepository: id is required');
    if (!message.session_id)
      throw new Error('ChatMessageRepository: session_id is required');
    if (!message.type)
      throw new Error('ChatMessageRepository: type is required');
    if (typeof message.content !== 'string')
      throw new Error('ChatMessageRepository: content must be a string');

    const sql = `
      INSERT INTO chat_messages (id, session_id, user_id, type, content, created_at, confirmed_entity_ids, is_current)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        content = excluded.content,
        type = excluded.type,
        confirmed_entity_ids = excluded.confirmed_entity_ids,
        is_current = CASE
          WHEN chat_messages.is_current = 0 THEN 0
          ELSE excluded.is_current
        END
      WHERE chat_messages.user_id IS NULL
         OR chat_messages.user_id = excluded.user_id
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
   *
   * P-60: tiebreaker on `id ASC` so messages with identical created_at
   * (same millisecond, common for batch persistence) have a deterministic
   * order.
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
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ session_id: string }>(sql, params);
    return row?.session_id ?? null;
  }

  /**
   * P-56: return just the confirmed_entity_ids recorded against a
   * session so callers that only need the pronoun-resolution context
   * don't have to pull the full message bodies.
   *
   * P-55: deserialises the JSON column at the repository boundary.
   * Upstream callers work with string[] instead of untyped JSON.
   */
  async getConfirmedEntityIds(
    sessionId: string,
    userId: string | null = null
  ): Promise<string[]> {
    const rows = await this.getSessionMessages(sessionId, userId);
    const out: string[] = [];
    for (const r of rows) {
      if (!r.confirmed_entity_ids) continue;
      try {
        const parsed = JSON.parse(r.confirmed_entity_ids);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === 'string') out.push(id);
          }
        }
      } catch {
        // corrupt JSON; skip rather than throwing — callers use this
        // for best-effort context rebuild on session restore.
      }
    }
    return out;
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
   * P-58: prune old sessions in a single UPDATE rather than one per
   * session. We compute the cutoff `created_at` for the N-th latest
   * session and soft-delete everything older in one statement, so a
   * large history compaction doesn't generate N round-trips.
   *
   * P-19 (hardened post-review): required `userId` so pruning is
   * partitioned per-user. Without this, a noisy user's sessions could
   * push another user's sessions below the top-N cutoff and
   * accidentally soft-delete them.
   *
   * The sessions list → keepIds → UPDATE sequence runs inside a single
   * transaction so a concurrent save can't add a session between the
   * SELECT and the UPDATE and end up losing rows. BaseRepository
   * exposes the transaction helper on the underlying db.
   */
  async pruneOldSessions(userId: string, keepCount = 10): Promise<void> {
    if (!userId) {
      throw new Error(
        'ChatMessageRepository.pruneOldSessions: userId required'
      );
    }
    // Find the latest created_at per session for this user so we can
    // pick the cutoff of the N-th most-recent session.
    const sessionsSql = `
      SELECT session_id, MAX(created_at) AS latest
      FROM chat_messages
      WHERE is_current = 1
        AND (user_id = ? OR user_id IS NULL)
      GROUP BY session_id
      ORDER BY latest DESC
    `;
    this.transaction(() => {
      const sessions = this.executeQuery<{
        session_id: string;
        latest: string;
      }>(sessionsSql, [userId]);

      if (sessions.length <= keepCount) return;

      const keepIds = sessions.slice(0, keepCount).map((s) => s.session_id);
      if (keepIds.length === 0) return;
      const placeholders = keepIds.map(() => '?').join(',');

      // Scope by user so this user's "older" sessions don't touch
      // other users' rows. The transaction wrap prevents a concurrent
      // saveMessage between SELECT and UPDATE from being miscategorised.
      this.executeStatement(
        `UPDATE chat_messages
           SET is_current = 0
         WHERE is_current = 1
           AND (user_id = ? OR user_id IS NULL)
           AND session_id NOT IN (${placeholders})`,
        [userId, ...keepIds]
      );
    });
  }

  /**
   * P-57: hard-delete sessions (GDPR). Removes rows outright instead
   * of soft-deleting them so a deletion request is actually fulfilled.
   * Returns the number of rows removed.
   *
   * P-19 (hardened post-review): required `userId` so a single call
   * can't nuke every user's soft-deleted history. Pass the erasing
   * user's id; legacy NULL-owner rows are included because they are
   * shared across users and no single user "owns" them — if you want
   * to clear legacy rows only, use `purgeLegacyDeleted()`.
   */
  async purgeDeleted(userId: string): Promise<number> {
    if (!userId) {
      throw new Error('ChatMessageRepository.purgeDeleted: userId required');
    }
    const result = this.executeStatement(
      `DELETE FROM chat_messages
         WHERE is_current = 0
           AND (user_id = ? OR user_id IS NULL)`,
      [userId]
    );
    return result.changes ?? 0;
  }

  // ── Abstract method stubs (required by BaseRepository) ─────────────────

  async create(data: Partial<ChatMessageRow>): Promise<ChatMessageRow> {
    // P-61: enforce required fields at the repository boundary rather
    // than silently defaulting to '' which creates orphan rows that
    // confuse later queries.
    if (!data.id) throw new Error('ChatMessageRepository: id is required');
    if (!data.session_id)
      throw new Error('ChatMessageRepository: session_id is required');

    const row: ChatMessageRow = {
      id: data.id,
      session_id: data.session_id,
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

  /**
   * P-57: findById now filters `is_current = 1` by default so the
   * repository presents a consistent "live row" view. Callers that
   * need a soft-deleted row should query the table directly.
   */
  async findById(id: string): Promise<ChatMessageRow | null> {
    return this.executeQueryOne<ChatMessageRow>(
      `SELECT * FROM chat_messages WHERE id = ? AND is_current = 1`,
      [id]
    );
  }

  async findByIds(ids: string[]): Promise<ChatMessageRow[]> {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.executeQuery<ChatMessageRow>(
      `SELECT * FROM chat_messages WHERE id IN (${placeholders}) AND is_current = 1`,
      ids
    );
  }

  /**
   * P-54: whitelist columns before composing the SET clause. Without
   * this, a caller that forwards an unsanitised object (e.g. request
   * body) can set arbitrary columns or inject SQL via the key name.
   */
  async update(
    id: string,
    data: Partial<ChatMessageRow>
  ): Promise<ChatMessageRow | null> {
    const fields = Object.keys(data).filter(
      (k): k is keyof ChatMessageRow =>
        k !== 'id' && UPDATABLE_COLUMNS.has(k as keyof ChatMessageRow)
    );
    if (fields.length === 0) return this.findById(id);
    const setClause = fields.map((f) => `${f} = ?`).join(', ');
    const params: unknown[] = fields.map(
      (f) => (data as Record<string, unknown>)[f] ?? null
    );
    params.push(id);
    this.executeStatement(
      `UPDATE chat_messages SET ${setClause} WHERE id = ?`,
      params
    );
    return this.findById(id);
  }

  /**
   * P-57: soft-delete via is_current=0 so the row is still auditable
   * and recoverable. Returns true when a live row flipped to deleted.
   */
  async delete(id: string): Promise<boolean> {
    const result = this.executeStatement(
      `UPDATE chat_messages SET is_current = 0 WHERE id = ? AND is_current = 1`,
      [id]
    );
    return (result.changes ?? 0) > 0;
  }
}
