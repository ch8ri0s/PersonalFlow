// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('better-sqlite3');
vi.unmock('fs');

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import {
  ChatMessageRepository,
  type ChatMessageRow,
} from '../../../src/repositories/ChatMessageRepository';

function createTestDb() {
  const sqliteDb = new Database(':memory:');
  // Schema matches migrations 20260416 (create) + 20260418 (add user_id) —
  // tests run against the final post-migration shape.
  const schemaSql = `
    CREATE TABLE chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT,
      type TEXT NOT NULL CHECK(type IN ('user','assistant','preview-card','batch-preview-card','enrichment-preview-card')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      confirmed_entity_ids TEXT,
      is_current INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX idx_chat_messages_session ON chat_messages(session_id, created_at);
    CREATE INDEX idx_chat_messages_user_session ON chat_messages(user_id, session_id, created_at);
  `;
  sqliteDb.exec(schemaSql);
  // Mirror the production MainDatabaseService surface the repository
  // relies on. `withTransaction` wraps the callback via better-sqlite3's
  // native transaction helper so our tests exercise the real SQL path.
  const dbService = {
    db: sqliteDb,
    withTransaction<R>(cb: () => R): R {
      return sqliteDb.transaction(cb)();
    },
  } as any;
  return { sqliteDb, dbService };
}

function makeMessage(overrides: Partial<ChatMessageRow> = {}): ChatMessageRow {
  return {
    id: `msg-${Date.now()}-${Math.random()}`,
    session_id: 'session-1',
    type: 'user',
    content: 'Hello world',
    created_at: new Date().toISOString(),
    confirmed_entity_ids: null,
    is_current: 1,
    ...overrides,
  };
}

describe('ChatMessageRepository', () => {
  let sqliteDb: Database.Database;
  let repo: ChatMessageRepository;

  beforeEach(() => {
    const testDb = createTestDb();
    sqliteDb = testDb.sqliteDb;
    repo = new ChatMessageRepository(testDb.dbService);
  });

  afterEach(() => {
    sqliteDb.close();
  });

  describe('saveMessage', () => {
    it('should save a message and retrieve it by session', async () => {
      const msg = makeMessage({ id: 'msg-1', session_id: 'sess-a' });
      await repo.saveMessage(msg);

      const results = await repo.getSessionMessages('sess-a');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('msg-1');
      expect(results[0].content).toBe('Hello world');
    });

    it('should save confirmed_entity_ids as JSON string', async () => {
      const msg = makeMessage({
        id: 'msg-ids',
        confirmed_entity_ids: JSON.stringify(['ent-1', 'ent-2']),
      });
      await repo.saveMessage(msg);

      const found = await repo.findById('msg-ids');
      expect(found).not.toBeNull();
      const parsed = JSON.parse(found!.confirmed_entity_ids!);
      expect(parsed).toEqual(['ent-1', 'ent-2']);
    });
  });

  describe('getSessionMessages', () => {
    it('should return messages ordered by created_at ascending', async () => {
      await repo.saveMessage(
        makeMessage({
          id: 'msg-late',
          session_id: 'sess-b',
          created_at: '2026-04-17T12:00:00Z',
        })
      );
      await repo.saveMessage(
        makeMessage({
          id: 'msg-early',
          session_id: 'sess-b',
          created_at: '2026-04-17T10:00:00Z',
        })
      );

      const results = await repo.getSessionMessages('sess-b');
      expect(results).toHaveLength(2);
      expect(results[0].id).toBe('msg-early');
      expect(results[1].id).toBe('msg-late');
    });

    it('should respect the limit parameter', async () => {
      for (let i = 0; i < 5; i++) {
        await repo.saveMessage(
          makeMessage({
            id: `msg-${i}`,
            session_id: 'sess-c',
            created_at: `2026-04-17T${String(10 + i).padStart(2, '0')}:00:00Z`,
          })
        );
      }

      const results = await repo.getSessionMessages('sess-c', null, 3);
      expect(results).toHaveLength(3);
    });

    it('should not return soft-deleted messages', async () => {
      await repo.saveMessage(
        makeMessage({ id: 'active', session_id: 'sess-d' })
      );
      await repo.saveMessage(
        makeMessage({ id: 'deleted', session_id: 'sess-d', is_current: 0 })
      );

      const results = await repo.getSessionMessages('sess-d');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('active');
    });

    it('should isolate sessions', async () => {
      await repo.saveMessage(
        makeMessage({ id: 'msg-s1', session_id: 'sess-1' })
      );
      await repo.saveMessage(
        makeMessage({ id: 'msg-s2', session_id: 'sess-2' })
      );

      const results = await repo.getSessionMessages('sess-1');
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('msg-s1');
    });
  });

  describe('getLatestSessionId', () => {
    it('should return null when no messages exist', async () => {
      const result = await repo.getLatestSessionId();
      expect(result).toBeNull();
    });

    it('should return the session with the most recent message', async () => {
      await repo.saveMessage(
        makeMessage({
          id: 'old-msg',
          session_id: 'old-session',
          created_at: '2026-04-15T10:00:00Z',
        })
      );
      await repo.saveMessage(
        makeMessage({
          id: 'new-msg',
          session_id: 'new-session',
          created_at: '2026-04-17T10:00:00Z',
        })
      );

      const result = await repo.getLatestSessionId();
      expect(result).toBe('new-session');
    });
  });

  describe('pruneOldSessions', () => {
    it('should soft-delete messages from sessions beyond keepCount', async () => {
      for (let s = 0; s < 3; s++) {
        await repo.saveMessage(
          makeMessage({
            id: `s${s}-msg`,
            session_id: `session-${s}`,
            created_at: `2026-04-${String(10 + s).padStart(2, '0')}T10:00:00Z`,
          })
        );
      }

      await repo.pruneOldSessions('user-1', 2);

      const pruned = await repo.getSessionMessages('session-0');
      expect(pruned).toHaveLength(0);

      const kept1 = await repo.getSessionMessages('session-1');
      const kept2 = await repo.getSessionMessages('session-2');
      expect(kept1).toHaveLength(1);
      expect(kept2).toHaveLength(1);
    });

    it('should not prune if session count <= keepCount', async () => {
      await repo.saveMessage(
        makeMessage({ id: 'only-msg', session_id: 'only-session' })
      );

      await repo.pruneOldSessions('user-1', 10);

      const results = await repo.getSessionMessages('only-session');
      expect(results).toHaveLength(1);
    });
  });

  describe('CRUD abstract implementations', () => {
    it('create should return the saved row', async () => {
      const row = await repo.create({
        id: 'create-test',
        session_id: 'sess-create',
        type: 'assistant',
        content: 'Created via create()',
      });
      expect(row.id).toBe('create-test');
      const found = await repo.findById('create-test');
      expect(found).not.toBeNull();
    });

    it('findByIds should return matching rows', async () => {
      await repo.saveMessage(makeMessage({ id: 'fa', session_id: 'sess' }));
      await repo.saveMessage(makeMessage({ id: 'fb', session_id: 'sess' }));

      const results = await repo.findByIds(['fa', 'fb']);
      expect(results).toHaveLength(2);
    });

    it('update should modify the message', async () => {
      await repo.saveMessage(makeMessage({ id: 'upd-1', content: 'original' }));
      const updated = await repo.update('upd-1', { content: 'modified' });
      expect(updated?.content).toBe('modified');
    });

    it('delete should remove the message', async () => {
      await repo.saveMessage(makeMessage({ id: 'del-1' }));
      const deleted = await repo.delete('del-1');
      expect(deleted).toBe(true);
      const found = await repo.findById('del-1');
      expect(found).toBeNull();
    });
  });

  // Regression coverage for the post-review P-19 hardening sweep.
  // Findings #1, #2, #4, #5, #6, #7 from the Epic 38 backend review.
  describe('P-19 ownership hardening', () => {
    it('saveMessage upsert does not clobber another user_id', async () => {
      await repo.saveMessage(
        makeMessage({
          id: 'msg-clobber',
          session_id: 'sess-x',
          user_id: 'alice',
          content: 'alice wrote this',
        })
      );

      // Bob replays a save with the same id — the ON CONFLICT WHERE
      // clause must refuse to update because user_id mismatches.
      await repo.saveMessage(
        makeMessage({
          id: 'msg-clobber',
          session_id: 'sess-x',
          user_id: 'bob',
          content: 'bob hijacked this',
        })
      );

      const row = await repo.findById('msg-clobber');
      expect(row?.content).toBe('alice wrote this');
      expect(row?.user_id).toBe('alice');
    });

    it('saveMessage upsert DOES adopt a legacy NULL-owner row', async () => {
      // Legacy row written before the user_id column existed.
      await repo.saveMessage(
        makeMessage({
          id: 'msg-legacy',
          session_id: 'sess-x',
          user_id: null,
          content: 'legacy',
        })
      );

      // A subsequent save from alice upgrades ownership.
      await repo.saveMessage(
        makeMessage({
          id: 'msg-legacy',
          session_id: 'sess-x',
          user_id: 'alice',
          content: 'upgraded',
        })
      );

      const row = await repo.findById('msg-legacy');
      expect(row?.content).toBe('upgraded');
      // NOTE: the ON CONFLICT SET clause does not touch user_id today
      // because user_id is not in UPDATABLE_COLUMNS — the legacy NULL
      // stays NULL. We document this explicitly: ownership is only
      // assigned on fresh INSERT, not retroactively on upsert.
      expect(row?.user_id).toBeNull();
    });

    it('saveMessage upsert does not resurrect a soft-deleted row', async () => {
      await repo.saveMessage(
        makeMessage({
          id: 'msg-ghost',
          session_id: 'sess-x',
          user_id: 'alice',
        })
      );
      await repo.delete('msg-ghost');

      await repo.saveMessage(
        makeMessage({
          id: 'msg-ghost',
          session_id: 'sess-x',
          user_id: 'alice',
          content: 'resurrection attempt',
        })
      );

      const row = sqliteDb
        .prepare(`SELECT is_current, content FROM chat_messages WHERE id = ?`)
        .get('msg-ghost') as
        | { is_current: number; content: string }
        | undefined;
      expect(row?.is_current).toBe(0);
    });

    it('update() rejects user_id reassignment', async () => {
      await repo.saveMessage(
        makeMessage({
          id: 'msg-reassign',
          session_id: 'sess-x',
          user_id: 'alice',
        })
      );

      await repo.update('msg-reassign', {
        content: 'edited',
        // attempt to transfer ownership — must be silently dropped
        user_id: 'bob',
      } as Partial<ChatMessageRow>);

      const row = await repo.findById('msg-reassign');
      expect(row?.content).toBe('edited');
      expect(row?.user_id).toBe('alice');
    });

    it('purgeDeleted requires a userId and is scoped', async () => {
      // alice has one soft-deleted row, bob has one — purging as alice
      // must only remove alice's row.
      await repo.saveMessage(
        makeMessage({
          id: 'msg-alice-del',
          session_id: 'sess-a',
          user_id: 'alice',
          is_current: 0,
        })
      );
      await repo.saveMessage(
        makeMessage({
          id: 'msg-bob-del',
          session_id: 'sess-b',
          user_id: 'bob',
          is_current: 0,
        })
      );

      const removed = await repo.purgeDeleted('alice');
      expect(removed).toBe(1);

      const bobRow = sqliteDb
        .prepare(`SELECT id FROM chat_messages WHERE id = ?`)
        .get('msg-bob-del') as { id: string } | undefined;
      expect(bobRow?.id).toBe('msg-bob-del');

      // calling without a userId throws
      // @ts-expect-error — intentionally omit userId
      await expect(repo.purgeDeleted()).rejects.toThrow(/userId required/);
    });

    it('pruneOldSessions partitions by user_id', async () => {
      // alice has 3 sessions, bob has 3 sessions. Pruning alice with
      // keepCount=1 must leave all 3 of bob's sessions intact.
      for (let s = 0; s < 3; s++) {
        await repo.saveMessage(
          makeMessage({
            id: `alice-${s}`,
            session_id: `alice-sess-${s}`,
            user_id: 'alice',
            created_at: `2026-04-${String(10 + s).padStart(2, '0')}T10:00:00Z`,
          })
        );
        await repo.saveMessage(
          makeMessage({
            id: `bob-${s}`,
            session_id: `bob-sess-${s}`,
            user_id: 'bob',
            created_at: `2026-04-${String(10 + s).padStart(2, '0')}T10:00:00Z`,
          })
        );
      }

      await repo.pruneOldSessions('alice', 1);

      // alice should have 1 remaining active session
      const aliceActive = sqliteDb
        .prepare(
          `SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND is_current = 1`
        )
        .get('alice') as { n: number };
      expect(aliceActive.n).toBe(1);

      // bob should still have all 3
      const bobActive = sqliteDb
        .prepare(
          `SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND is_current = 1`
        )
        .get('bob') as { n: number };
      expect(bobActive.n).toBe(3);
    });
  });
});
