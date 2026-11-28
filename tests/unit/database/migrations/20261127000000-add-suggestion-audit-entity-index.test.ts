// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261127000000-add-suggestion-audit-entity-index
 *
 * DW-335: an index on `ai_suggestion_audit(entity_id)`, idempotent,
 * reversible, and a no-op when the audit table is missing.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261127000000-add-suggestion-audit-entity-index';

const asMigrationDb = (db: Database.Database) =>
  db as unknown as BetterSqlite3Ciphers.Database;

function indexNames(db: Database.Database): string[] {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'ai_suggestion_audit'`
      )
      .all() as Array<{ name: string }>
  ).map((r) => r.name);
}

function withAuditTable(): Database.Database {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE ai_suggestion_audit (
    id TEXT PRIMARY KEY, suggestion_id TEXT NOT NULL, action TEXT NOT NULL,
    user_id TEXT, entity_id TEXT, original_payload TEXT, before_json TEXT,
    created_at TEXT NOT NULL
  );`);
  return db;
}

describe('20261127000000-add-suggestion-audit-entity-index', () => {
  it('creates the entity_id index and the planner uses it', () => {
    const db = withAuditTable();
    up(asMigrationDb(db));
    expect(indexNames(db)).toContain('idx_suggestion_audit_entity_id');
    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN SELECT id FROM ai_suggestion_audit WHERE entity_id = ?`
      )
      .all('c1') as Array<{ detail: string }>;
    expect(plan.map((p) => p.detail).join(' ')).toContain(
      'idx_suggestion_audit_entity_id'
    );
    db.close();
  });

  it('is idempotent and reversible', () => {
    const db = withAuditTable();
    up(asMigrationDb(db));
    expect(() => up(asMigrationDb(db))).not.toThrow();
    down(asMigrationDb(db));
    expect(indexNames(db)).not.toContain('idx_suggestion_audit_entity_id');
    db.close();
  });

  it('skips when the audit table does not exist', () => {
    const db = new Database(':memory:');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(() => up(asMigrationDb(db))).not.toThrow();
    db.close();
  });
});
