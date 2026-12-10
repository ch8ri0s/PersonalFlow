// SPDX-License-Identifier: EUPL-1.2
/**
 * Minimal real-SQLite schema for the Story 49.2 gap-rollup unit tests: only
 * the columns `GapRollupRepository` reads, mirroring the migrations
 * (`20251001000000-create-kg-core-tables`, `20251117000000-add-dedup-merge-tables`,
 * `20260713010000-add-contact-interactions`). Story 49.4 added the tables and
 * columns the disposition reads need.
 * The full migrated-database parity check lives in
 * `tests/integration/kg/gapRollupParity.test.ts`.
 */
import type Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';

export function createGapRollupSchema(rawDb: Database.Database): void {
  rawDb.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      last_interaction_at TEXT
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    );
    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE merge_history (
      id TEXT PRIMARY KEY,
      source_entity_ids TEXT NOT NULL,
      target_entity_id TEXT NOT NULL,
      merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      is_undone INTEGER DEFAULT 0
    );
    CREATE TABLE contact_interactions (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      source TEXT,
      interaction_type TEXT,
      occurred_at TEXT NOT NULL
    );
  `);
}

export function gapRollupDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: (sql: string, params?: unknown[]) =>
      Promise.resolve(rawDb.prepare(sql).all(...(params ?? [])) as any[]),
    run: (sql: string, params?: unknown[]) =>
      Promise.resolve(rawDb.prepare(sql).run(...(params ?? [])) as any),
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb: () => unknown) => rawDb.transaction(cb as any)(),
    isConnected: () => true,
    initialize: () => Promise.resolve(),
  } as unknown as IDatabaseAccess;
}

export interface GapRollupSeeder {
  entity(
    id: string,
    type: string,
    options?: {
      name?: string | null;
      properties?: Record<string, unknown> | null;
      createdAt?: string | null;
      lastInteractionAt?: string | null;
      isCurrent?: number;
      deletedAt?: string | null;
    }
  ): void;
  relation(
    id: string,
    from: string,
    to: string,
    type: string,
    options?: { properties?: string | null; isCurrent?: number }
  ): void;
  /** `source` defaults to `agent`, a recorded (non-hidden) source (Story 89.5). */
  interaction(
    id: string,
    contactId: string,
    occurredAt: string,
    source?: string
  ): void;
}

export function gapRollupSeeder(rawDb: Database.Database): GapRollupSeeder {
  return {
    entity(id, type, options = {}) {
      rawDb
        .prepare(
          `INSERT INTO entities
             (id, type, name, properties, is_current, created_at, deleted_at, last_interaction_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          type,
          options.name ?? null,
          options.properties === null
            ? null
            : JSON.stringify(options.properties ?? {}),
          options.isCurrent ?? 1,
          options.createdAt === undefined
            ? '2026-01-01 00:00:00'
            : options.createdAt,
          options.deletedAt ?? null,
          options.lastInteractionAt ?? null
        );
    },
    relation(id, from, to, type, options = {}) {
      rawDb
        .prepare(
          `INSERT INTO relations
             (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          from,
          to,
          type,
          options.properties === undefined ? '{}' : options.properties,
          options.isCurrent ?? 1
        );
    },
    interaction(id, contactId, occurredAt, source = 'agent') {
      rawDb
        .prepare(
          `INSERT INTO contact_interactions (id, contact_id, source, occurred_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(id, contactId, source, occurredAt);
    },
  };
}
