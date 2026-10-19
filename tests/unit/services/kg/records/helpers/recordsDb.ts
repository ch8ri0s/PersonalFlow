// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory SQLite harness for the typed-records layer: the minimal core
 * tables plus the three real slice-1a migrations, wrapped as an
 * `IDatabaseAccess` whose `withTransaction` is a real transaction.
 *
 * Callers must `vi.unmock('better-sqlite3')` before importing this module.
 */
import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import * as defs from '../../../../../../src/database/migrations/20261018100000-add-attribute-definitions';
import * as values from '../../../../../../src/database/migrations/20261018110000-add-entity-attribute-values';
import * as views from '../../../../../../src/database/migrations/20261018120000-add-saved-views';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

export interface RecordsDb {
  raw: BetterSqlite3.Database;
  access: IDatabaseAccess;
  close(): void;
}

export function createRecordsDb(): RecordsDb {
  const raw = new Database(':memory:');
  raw.pragma('foreign_keys = ON');
  raw.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_interaction_at TEXT
    );
    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);
  defs.up(raw as never);
  values.up(raw as never);
  views.up(raw as never);

  const access = {
    db: raw,
    prepare: (sql: string) => raw.prepare(sql),
    exec: (sql: string) => raw.exec(sql),
    withTransaction: <T>(callback: () => T): T => raw.transaction(callback)(),
    all: (sql: string, params: unknown[] = []) =>
      Promise.resolve(raw.prepare(sql).all(...params)),
    get: (sql: string, params: unknown[] = []) =>
      Promise.resolve(raw.prepare(sql).get(...params)),
    run: (sql: string, params: unknown[] = []) =>
      Promise.resolve(raw.prepare(sql).run(...params)),
    isConnected: () => raw.open,
  } as unknown as IDatabaseAccess;

  return { raw, access, close: () => raw.close() };
}

export function seedContact(
  db: RecordsDb,
  id: string,
  name: string,
  extra: { is_current?: number; type?: string; created_at?: string } = {}
): void {
  db.raw
    .prepare(
      `INSERT INTO entities (id, type, name, is_current, created_at) VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`
    )
    .run(
      id,
      extra.type ?? 'Contact',
      name,
      extra.is_current ?? 1,
      extra.created_at ?? null
    );
}
