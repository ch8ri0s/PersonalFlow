// SPDX-License-Identifier: EUPL-1.2
/**
 * In-memory SQLite fixture for the record timeline (Story 11-3).
 *
 * The KG core columns mirror `tests/integration/kg/helpers/kg-test-setup.ts`
 * (`KG_SCHEMA`), and `contact_interactions` is built by its real migration, so
 * the read model runs against real SQLite semantics (julianday, json_valid,
 * partial indexes) in the unit project, where diff coverage is measured.
 * `tests/integration/kg/recordTimeline.test.ts` re-proves the same reads on
 * the full KG harness to catch drift in this mirror.
 */
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { up as upContactInteractions } from '../../../../src/database/migrations/20260713010000-add-contact-interactions';

const KG_CORE = `
  CREATE TABLE entities (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT, properties JSON,
    is_current INTEGER DEFAULT 1, valid_to DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, deleted_at DATETIME
  );
  CREATE TABLE relations (
    id TEXT PRIMARY KEY, from_entity_id TEXT NOT NULL, to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL, properties JSON, is_current INTEGER DEFAULT 1,
    valid_to DATETIME, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, deleted_at DATETIME
  );
  CREATE TABLE observations (
    id TEXT PRIMARY KEY, entity_id TEXT NOT NULL, observed_at DATETIME NOT NULL,
    observer_type TEXT NOT NULL, observation_type TEXT NOT NULL, data JSON,
    confidence REAL DEFAULT 1.0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE merge_history (
    id TEXT PRIMARY KEY, source_entity_ids TEXT NOT NULL,
    source_entity_type TEXT NOT NULL, target_entity_id TEXT NOT NULL,
    field_selections TEXT NOT NULL, relationship_handling TEXT,
    merged_by TEXT NOT NULL, merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    merge_strategy TEXT DEFAULT 'manual', is_undone INTEGER DEFAULT 0,
    undone_at DATETIME, undone_by TEXT, undo_reason TEXT, duplicate_group_id TEXT
  );
  CREATE INDEX idx_relations_from ON relations(from_entity_id);
  CREATE INDEX idx_observations_entity ON observations(entity_id);
  CREATE INDEX idx_merge_history_target ON merge_history(target_entity_id);
`;

export function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: (sql, params) =>
      Promise.resolve(rawDb.prepare(sql).all(...(params ?? [])) as any[]),
    get: (sql, params) =>
      Promise.resolve(rawDb.prepare(sql).get(...(params ?? []))),
    run: (sql, params) =>
      Promise.resolve(rawDb.prepare(sql).run(...(params ?? [])) as any),
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

export async function createTimelineDb(): Promise<Database.Database> {
  const rawDb = new Database(':memory:');
  rawDb.exec(KG_CORE);
  await upContactInteractions(rawDb as never);
  return rawDb;
}

/** Thin seeding helpers; every argument is a raw column value. */
export class TimelineSeeder {
  constructor(private readonly db: Database.Database) {}

  entity(opts: {
    type: string;
    name?: string;
    properties?: string | Record<string, unknown> | null;
    created_at?: string;
    is_current?: number;
    id?: string;
  }): string {
    const id = opts.id ?? randomUUID();
    const props = serializeProperties(opts.properties);
    this.db
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at)
         VALUES (?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`
      )
      .run(
        id,
        opts.type,
        opts.name ?? null,
        props,
        opts.is_current ?? 1,
        opts.created_at ?? null
      );
    return id;
  }

  relation(opts: {
    from: string;
    to: string;
    type: string;
    created_at?: string;
    is_current?: number;
    deleted_at?: string | null;
  }): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type,
           is_current, deleted_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))`
      )
      .run(
        id,
        opts.from,
        opts.to,
        opts.type,
        opts.is_current ?? 1,
        opts.deleted_at ?? null,
        opts.created_at ?? null
      );
    return id;
  }

  interaction(opts: {
    contact_id: string;
    source: string;
    interaction_type: string;
    occurred_at: string;
    source_ref: string;
    id?: string;
  }): string {
    const id = opts.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO contact_interactions
           (id, contact_id, source, interaction_type, occurred_at, source_ref)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        opts.contact_id,
        opts.source,
        opts.interaction_type,
        opts.occurred_at,
        opts.source_ref
      );
    return id;
  }

  observation(opts: {
    entity_id: string;
    observed_at: string;
    observation_type: string;
    data: string | Record<string, unknown> | null;
    id?: string;
  }): string {
    const id = opts.id ?? randomUUID();
    const data =
      opts.data === null || typeof opts.data === 'string'
        ? opts.data
        : JSON.stringify(opts.data);
    this.db
      .prepare(
        `INSERT INTO observations (id, entity_id, observed_at, observer_type,
           observation_type, data)
         VALUES (?, ?, ?, 'system', ?, ?)`
      )
      .run(id, opts.entity_id, opts.observed_at, opts.observation_type, data);
    return id;
  }

  merge(opts: {
    target: string;
    source_entity_ids: string;
    merged_at: string;
    is_undone?: number;
    merged_by?: string;
    id?: string;
  }): string {
    const id = opts.id ?? randomUUID();
    this.db
      .prepare(
        `INSERT INTO merge_history (id, source_entity_ids, source_entity_type,
           target_entity_id, field_selections, merged_by, merged_at, is_undone)
         VALUES (?, ?, 'Contact', ?, '{}', ?, ?, ?)`
      )
      .run(
        id,
        opts.source_entity_ids,
        opts.target,
        opts.merged_by ?? 'user',
        opts.merged_at,
        opts.is_undone ?? 0
      );
    return id;
  }
}

function serializeProperties(properties: unknown): string | null {
  if (properties === undefined || properties === null) return null;
  if (typeof properties === 'string') return properties;
  return JSON.stringify(properties);
}
