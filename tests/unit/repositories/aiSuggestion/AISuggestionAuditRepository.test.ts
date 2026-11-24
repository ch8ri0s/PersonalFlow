// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — approval audit rows: `recordApprovalRow` writes one row per
 * touched row with its before-value, and `getAuditHistory` returns it parsed,
 * in write order even within the same millisecond.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { AISuggestionRepository } from '../../../../src/repositories/AISuggestionRepository';
import { up as fixAiSuggestionsSchemaUp } from '../../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenAgentKindsUp } from '../../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  const migrationDb = db as unknown as BetterSqlite3Ciphers.Database;
  fixAiSuggestionsSchemaUp(migrationDb);
  db.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
    );
  `);
  widenAgentKindsUp(migrationDb);
  return db;
}

describe('AISuggestionAuditRepository approval rows (Story 77.6)', () => {
  let db: Database.Database;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-24T10:00:00.000Z'));
    db = createTestDatabase();
    repo = new AISuggestionRepository({
      db,
      withTransaction: <T>(callback: () => T): T => callback(),
      exec: (sql: string) => db.exec(sql),
    } as never);
    (repo as any).clearCache?.();
  });

  afterEach(() => {
    vi.useRealTimers();
    (repo as any).clearCache?.();
    db.close();
  });

  it('records created, changed and deleted rows and reads them back in write order', async () => {
    const suggestion = await repo.create({
      suggestionType: 'contact',
      payload: { first_name: 'Ada' },
      confidence: 0.8,
    });
    const before = { table: 'entities', row: { id: 'c1', name: 'Ada' } };

    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_created',
      user_id: 'u1',
      entity_id: 'r1',
      before_json: null,
    });
    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_updated',
      user_id: 'u1',
      entity_id: 'c1',
      before_json: before,
    });
    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_deleted',
      user_id: 'u1',
      entity_id: 'o1',
      before_json: { table: 'observations', row: { id: 'o1' } },
    });

    const history = await repo.getAuditHistory(suggestion.id);

    expect(
      history.map((a) => [a.action, a.entityId, a.userId, a.beforeJson])
    ).toEqual([
      ['created', undefined, undefined, undefined],
      ['entity_created', 'r1', 'u1', undefined],
      ['entity_updated', 'c1', 'u1', before],
      [
        'entity_deleted',
        'o1',
        'u1',
        { table: 'observations', row: { id: 'o1' } },
      ],
    ]);
    expect(
      db
        .prepare(
          `SELECT before_json FROM ai_suggestion_audit WHERE entity_id = 'r1'`
        )
        .get()
    ).toEqual({ before_json: null });
  });
});
