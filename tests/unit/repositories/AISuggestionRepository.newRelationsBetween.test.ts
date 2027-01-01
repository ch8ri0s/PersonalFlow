/**
 * Story 95.7 — `findNewRelationsBetween`: the `new_relation` suggestions in
 * the given statuses whose payload joins two contacts, either direction,
 * newest first. The pair filter runs in SQL; type and direction are the
 * caller's to confirm.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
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

describe('AISuggestionRepository.findNewRelationsBetween (Story 95.7)', () => {
  let db: Database.Database;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    db = createTestDatabase();
    repo = new AISuggestionRepository({
      db,
      withTransaction: <T>(cb: () => T): T => cb(),
    } as any);
    (repo as any).clearCache();
  });

  afterEach(() => {
    (repo as any).clearCache();
    db.close();
  });

  async function relation(
    from_id: string,
    to_id: string,
    options: { type?: 'new_relation' | 'contact'; at?: string } = {}
  ): Promise<string> {
    const row = await repo.create({
      suggestionType: options.type ?? 'new_relation',
      payload: { from_id, to_id, relation_type: 'knows' },
      confidence: 0.5,
      sourceContext: 'mcp-agent',
    });
    if (options.at) {
      db.prepare('UPDATE ai_suggestions SET created_at = ? WHERE id = ?').run(
        options.at,
        row.id
      );
    }
    return row.id;
  }

  it('returns rows joining the pair in either direction, newest first', async () => {
    const older = await relation('a', 'b', { at: '2026-01-01T00:00:00Z' });
    const newer = await relation('b', 'a', { at: '2026-02-01T00:00:00Z' });
    await relation('a', 'c');
    await relation('c', 'b');
    await relation('a', 'b', { type: 'contact' });

    const rows = await repo.findNewRelationsBetween(['a', 'b'], ['pending']);

    expect(rows.map((r) => r.id)).toEqual([newer, older]);
    expect(rows[0].payload).toEqual({
      from_id: 'b',
      to_id: 'a',
      relation_type: 'knows',
    });
  });

  it('filters by status', async () => {
    const pending = await relation('a', 'b');
    const dismissed = await relation('a', 'b');
    await repo.dismiss(dismissed, 'user');

    expect(
      (await repo.findNewRelationsBetween(['a', 'b'], ['dismissed'])).map(
        (r) => r.id
      )
    ).toEqual([dismissed]);
    expect(
      (
        await repo.findNewRelationsBetween(['a', 'b'], ['pending', 'deferred'])
      ).map((r) => r.id)
    ).toEqual([pending]);
  });

  it('answers nothing for no status', async () => {
    await relation('a', 'b');
    expect(await repo.findNewRelationsBetween(['a', 'b'], [])).toEqual([]);
  });
});
