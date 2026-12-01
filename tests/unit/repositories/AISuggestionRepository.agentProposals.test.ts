/**
 * Story 77.1 — agent proposals in `ai_suggestions`:
 *
 * - `createWithinPendingCap` counts the `(source, payload.provenance.session_id)`
 *   pending rows and inserts in one transaction; over the cap it writes
 *   nothing and announces nothing.
 * - `findWithOptions({ sourceContextPrefix: 'agent:' })` (the Inbox's From
 *   agents filter) matches the prefix exactly and combines with the others.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  AISuggestionRepository,
  type CreateSuggestionInput,
} from '../../../src/repositories/AISuggestionRepository';
import { AGENT_PENDING_CAP } from '../../../src/shared/agentSurface/agentProposal';
import { up as fixAiSuggestionsSchemaUp } from '../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';

function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  const migrationDb = db as unknown as BetterSqlite3Ciphers.Database;
  fixAiSuggestionsSchemaUp(migrationDb);
  widenJobChangeUp(migrationDb);
  db.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  return db;
}

function agentInput(
  email: string,
  session_id: string,
  host = 'claude-code'
): CreateSuggestionInput {
  return {
    suggestionType: 'contact',
    payload: {
      email,
      provenance: {
        host_id: host,
        session_id,
        tool: 'propose-contact',
        origin: 'user_request',
        at: '2026-11-26T10:00:00.000Z',
      },
    },
    confidence: 0.5,
    sourceContext: `agent:${host}`,
  };
}

describe('AISuggestionRepository — agent proposals (Story 77.1)', () => {
  let db: Database.Database;
  let repo: AISuggestionRepository;
  let emit: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    db = createTestDatabase();
    emit = vi.fn();
    repo = new AISuggestionRepository(
      { db, withTransaction: <T>(cb: () => T): T => cb() } as any,
      { graphChangePort: { emit } as any }
    );
    (repo as any).clearCache();
  });

  afterEach(() => {
    (repo as any).clearCache();
    db.close();
  });

  const cap = (sessionId: string, limit = 2, host = 'claude-code') => ({
    sourceContext: `agent:${host}`,
    sessionId,
    limit,
  });

  describe('createWithinPendingCap', () => {
    it('creates under the cap and announces the new row', async () => {
      const row = await repo.createWithinPendingCap(
        agentInput('a@example.com', 's1'),
        cap('s1')
      );
      expect(row).not.toBeNull();
      expect(row!.source_context).toBe('agent:claude-code');
      expect(row!.confidence).toBe(0.5);
      expect(JSON.parse(row!.payload).provenance.session_id).toBe('s1');
      expect(emit).toHaveBeenCalledWith({
        entity_type: 'suggestion',
        operation: 'created',
        entity_ids: [row!.id],
      });
      const audit = db
        .prepare(
          'SELECT action FROM ai_suggestion_audit WHERE suggestion_id = ?'
        )
        .all(row!.id);
      expect(audit).toEqual([{ action: 'created' }]);
    });

    it('refuses at the cap: no row, no audit, no announcement', async () => {
      await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1')
      );
      await repo.createWithinPendingCap(
        agentInput('b@x.example', 's1'),
        cap('s1')
      );
      emit.mockClear();

      const over = await repo.createWithinPendingCap(
        agentInput('c@x.example', 's1'),
        cap('s1')
      );

      expect(over).toBeNull();
      expect(emit).not.toHaveBeenCalled();
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM ai_suggestions')
        .get() as { n: number };
      expect(count.n).toBe(2);
      const audits = db
        .prepare('SELECT COUNT(*) AS n FROM ai_suggestion_audit')
        .get() as { n: number };
      expect(audits.n).toBe(2);
    });

    it('caps per session: another session of the same host is accepted', async () => {
      await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1')
      );
      await repo.createWithinPendingCap(
        agentInput('b@x.example', 's1'),
        cap('s1')
      );

      const other = await repo.createWithinPendingCap(
        agentInput('c@x.example', 's2'),
        cap('s2')
      );
      expect(other).not.toBeNull();
    });

    it('caps per host: the same session id under another host is accepted', async () => {
      await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1')
      );
      await repo.createWithinPendingCap(
        agentInput('b@x.example', 's1'),
        cap('s1')
      );

      const other = await repo.createWithinPendingCap(
        agentInput('c@x.example', 's1', 'cursor'),
        cap('s1', 2, 'cursor')
      );
      expect(other).not.toBeNull();
    });

    it('counts only pending rows: a reviewed proposal frees its slot', async () => {
      const first = await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1')
      );
      await repo.createWithinPendingCap(
        agentInput('b@x.example', 's1'),
        cap('s1')
      );
      await repo.dismiss(first!.id, 'user');

      const next = await repo.createWithinPendingCap(
        agentInput('c@x.example', 's1'),
        cap('s1')
      );
      expect(next).not.toBeNull();
    });
  });

  describe('createWithinPendingCap — awaiting review and guards', () => {
    it('counts a deferred proposal as still awaiting review', async () => {
      const first = await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1')
      );
      await repo.createWithinPendingCap(
        agentInput('b@x.example', 's1'),
        cap('s1')
      );
      await repo.defer(first!.id, 'user');

      expect(
        await repo.createWithinPendingCap(
          agentInput('c@x.example', 's1'),
          cap('s1')
        )
      ).toBeNull();
    });

    it('throws when the cap names another source than the suggestion', async () => {
      await expect(
        repo.createWithinPendingCap(
          agentInput('a@x.example', 's1', 'cursor'),
          cap('s1')
        )
      ).rejects.toThrow(/source context/);
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM ai_suggestions')
        .get() as { n: number };
      expect(count.n).toBe(0);
    });

    it('throws, rather than reporting the cap, when the written row cannot be read back', async () => {
      const crud = (repo as any).crud;
      const original = crud.executeQueryOne.bind(crud);
      vi.spyOn(crud, 'executeQueryOne').mockImplementation(
        (sql: unknown, params: unknown) =>
          String(sql).includes('SELECT * FROM ai_suggestions')
            ? null
            : original(sql, params)
      );
      await expect(
        repo.createWithinPendingCap(agentInput('a@x.example', 's1'), cap('s1'))
      ).rejects.toThrow('Failed to create suggestion');
      expect(emit).not.toHaveBeenCalled();
    });
  });

  // Story 77.3: the proposal tools' write-time pending re-check.
  describe('findWithOptions({ payloadEmail, createdSince })', () => {
    it('matches the address case-insensitively and only rows created since', async () => {
      const old = await repo.createWithinPendingCap(
        agentInput('Ada@X.example', 's1'),
        cap('s1', 10)
      );
      db.prepare('UPDATE ai_suggestions SET created_at = ? WHERE id = ?').run(
        '2026-01-01T00:00:00.000Z',
        old!.id
      );
      const since = '2026-06-01T00:00:00.000Z';
      const fresh = await repo.createWithinPendingCap(
        agentInput('ada@x.example', 's1'),
        cap('s1', 10)
      );
      await repo.createWithinPendingCap(
        agentInput('bob@x.example', 's1'),
        cap('s1', 10)
      );
      (repo as any).clearCache();

      const all = await repo.findWithOptions({ payloadEmail: 'ada@x.example' });
      expect(all.map((r) => r.id).sort((a, b) => a.localeCompare(b))).toEqual(
        [old!.id, fresh!.id].sort((a, b) => a.localeCompare(b))
      );
      const recent = await repo.findWithOptions({
        status: ['pending', 'deferred'],
        payloadEmail: 'ada@x.example',
        createdSince: since,
      });
      expect(recent.map((r) => r.id)).toEqual([fresh!.id]);
    });
  });

  // Story 77.3 (decided 2026-11-27): the cap matches the batch limit.
  describe('AGENT_PENDING_CAP', () => {
    it('is 500, counting pending and deferred rows of one session', async () => {
      expect(AGENT_PENDING_CAP).toBe(500);
      const atCap = cap('s1', AGENT_PENDING_CAP);
      for (let i = 0; i < AGENT_PENDING_CAP - 1; i++) {
        expect(
          await repo.createWithinPendingCap(
            agentInput(`p${i}@x.example`, 's1'),
            atCap
          )
        ).not.toBeNull();
      }
      // A deferred row still counts against the session's cap.
      const last = await repo.createWithinPendingCap(
        agentInput('last@x.example', 's1'),
        atCap
      );
      await repo.defer(last!.id, 'user');
      expect(
        await repo.createWithinPendingCap(
          agentInput('over@x.example', 's1'),
          atCap
        )
      ).toBeNull();
      expect(
        await repo.createWithinPendingCap(
          agentInput('other@x.example', 's2'),
          cap('s2', AGENT_PENDING_CAP)
        )
      ).not.toBeNull();
    });
  });

  describe('findWithOptions({ sourceContextPrefix })', () => {
    beforeEach(async () => {
      await repo.createWithinPendingCap(
        agentInput('a@x.example', 's1'),
        cap('s1', 50)
      );
      await repo.create({
        suggestionType: 'company',
        payload: { name: 'Acme' },
        confidence: 0.5,
        sourceContext: 'agent:cursor',
      });
      for (const source of [
        'mcp-agent',
        'gmail_scan',
        'agentx',
        'Agent:claude-code',
      ]) {
        await repo.create({
          suggestionType: 'contact',
          payload: { email: `${source}@x.example` },
          confidence: 0.9,
          sourceContext: source,
        });
      }
    });

    it('lists only agent:<host_id> sources, exactly and case-sensitively', async () => {
      const rows = await repo.findWithOptions({
        sourceContextPrefix: 'agent:',
      });
      expect(rows.map((r) => r.sourceContext).sort()).toEqual([
        'agent:claude-code',
        'agent:cursor',
      ]);
    });

    it('combines with the type filter', async () => {
      const rows = await repo.findWithOptions({
        sourceContextPrefix: 'agent:',
        suggestionType: 'contact',
      });
      expect(rows.map((r) => r.sourceContext)).toEqual(['agent:claude-code']);
    });

    it('combines with the confidence and status filters', async () => {
      expect(
        await repo.findWithOptions({
          sourceContextPrefix: 'agent:',
          minConfidence: 0.8,
        })
      ).toEqual([]);
      expect(
        await repo.findWithOptions({
          sourceContextPrefix: 'agent:',
          status: 'dismissed',
        })
      ).toEqual([]);
    });
  });
});
