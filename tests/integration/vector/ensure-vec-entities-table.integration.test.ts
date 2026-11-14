// SPDX-License-Identifier: EUPL-1.2
/**
 * Startup repair of vec_entities (src/main/db/helpers/vec-entities-table.ts).
 *
 * Both vec migrations no-op without sqlite-vec and are still recorded as run,
 * so a database opened once without the extension never gets the table from
 * migrations. `ensureVecEntitiesTable()` runs on every writable open after
 * migrations and creates it the first time the extension is loaded.
 *
 * Real SQLite throughout: raw connections for the helper's own contract, and
 * the real `MainDatabaseService.initialize()` against a temp file for the
 * "recorded as done but table missing" repair on the next open.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

// No vi.mock() of the extension loader: node-db runs with isolate:false, so a
// module mock here would not intercept a MainDatabaseService already imported
// by an earlier file. The states are produced for real instead (see below).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as sqliteVec from 'sqlite-vec';
import type BetterSqlite3 from 'better-sqlite3';
import { getDatabaseConstructor } from '../../../src/database/sqliteLoader';
import { logger } from '../../../src/utils/logger';
import {
  ensureVecEntitiesTable,
  VEC_ENTITIES_DDL,
} from '../../../src/main/db/helpers/vec-entities-table';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { RepositoryManager } from '../../../src/repositories/RepositoryManager';
import { up as originalUp } from '../../../src/database/migrations/20260520000000-create-vec-entities-table';
import { up as recreateUp } from '../../../src/database/migrations/20261113000000-recreate-vec-entities-table';

type Db = BetterSqlite3.Database;

const VEC_MIGRATIONS = [
  '20260520000000-create-vec-entities-table.ts',
  '20261113000000-recreate-vec-entities-table.ts',
];

function openMemoryDb(with_vec: boolean): Db {
  const Database = getDatabaseConstructor();
  const db = new Database(':memory:');
  if (with_vec) sqliteVec.load(db);
  return db;
}

function openFileDb(file: string, with_vec: boolean): Db {
  const Database = getDatabaseConstructor();
  const db = new Database(file);
  if (with_vec) sqliteVec.load(db);
  return db;
}

function vecTableSql(db: Db): string | null {
  const rows = db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vec_entities'"
    )
    .all() as Array<{ sql: string }>;
  return rows.length === 0 ? null : rows[0].sql;
}

function embedding(fill: number): Buffer {
  return Buffer.from(new Float32Array(384).fill(fill).buffer);
}

describe('ensureVecEntitiesTable (raw connection)', () => {
  let db: Db | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
    vi.restoreAllMocks();
  });

  it('creates the table when missing and the extension is loaded', () => {
    db = openMemoryDb(true);
    expect(vecTableSql(db)).toBeNull();

    const result = ensureVecEntitiesTable(db, {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('created');
    db.prepare(
      'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
    ).run('e1', embedding(0.1), BigInt(1));
    const hit = db
      .prepare(
        'SELECT entity_id FROM vec_entities WHERE embedding MATCH ? AND k = 1 AND is_current = 1'
      )
      .all(embedding(0.1)) as Array<{ entity_id: string }>;
    expect(hit).toEqual([{ entity_id: 'e1' }]);
  });

  it('leaves an existing table and its rows untouched', () => {
    db = openMemoryDb(true);
    db.exec(VEC_ENTITIES_DDL);
    db.prepare(
      'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
    ).run('kept', embedding(0.2), BigInt(1));
    const sql_before = vecTableSql(db);

    const result = ensureVecEntitiesTable(db, {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('present');
    expect(vecTableSql(db)).toBe(sql_before);
    expect(
      db.prepare('SELECT entity_id, is_current FROM vec_entities').all()
    ).toEqual([{ entity_id: 'kept', is_current: 1 }]);
  });

  it('does not throw, creates nothing, and logs once when the extension is not loaded', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    db = openMemoryDb(false);

    const result = ensureVecEntitiesTable(db, {
      vector_extension_loaded: false,
      writable: true,
    });

    expect(result).toBe('skipped_no_extension');
    expect(vecTableSql(db)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('sqlite-vec not loaded');
  });

  it('runs no DDL on a read-only connection', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-vec-ro-'));
    const file = path.join(tmp, 'ro.db');
    try {
      openFileDb(file, false).close();
      const Database = getDatabaseConstructor();
      db = new Database(file, { readonly: true });
      sqliteVec.load(db);

      const result = ensureVecEntitiesTable(db, {
        vector_extension_loaded: true,
        writable: false,
      });

      expect(result).toBe('skipped_read_only');
      expect(vecTableSql(db)).toBeNull();
    } finally {
      db?.close();
      db = undefined;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('produces exactly the schema the migrations create (single DDL)', async () => {
    const from_original = openMemoryDb(true);
    const from_recreate = openMemoryDb(true);
    db = openMemoryDb(true);
    try {
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await originalUp(from_original as never);
      await recreateUp(from_recreate as never);
      ensureVecEntitiesTable(db, {
        vector_extension_loaded: true,
        writable: true,
      });

      const expected_sql =
        'CREATE VIRTUAL TABLE vec_entities\n      USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)';
      expect(vecTableSql(from_original)).toBe(expected_sql);
      expect(vecTableSql(from_recreate)).toBe(expected_sql);
      expect(vecTableSql(db)).toBe(expected_sql);
    } finally {
      from_original.close();
      from_recreate.close();
    }
  });
});

describe('MainDatabaseService.initialize() repairs vec_entities on open', () => {
  let tmp_dir: string;
  let db_path: string;
  let saved_encryption: string | undefined;
  let saved_mcp: string | undefined;
  const repo_cwd = process.cwd();

  /**
   * Leave db_path fully migrated with both vec migrations recorded but no
   * vec_entities — what a launch without the extension leaves behind. A real
   * open migrates the file, then a raw connection drops the table (dropping a
   * vec0 table needs the module, hence the extension on that connection).
   */
  async function seedRecordedButMissing(): Promise<void> {
    const seed = new MainDatabaseService(db_path);
    await seed.initialize();
    await seed.close();
    const raw = openFileDb(db_path, true);
    try {
      raw.exec('DROP TABLE vec_entities');
    } finally {
      raw.close();
    }
  }

  beforeEach(() => {
    saved_encryption = process.env.DATABASE_ENCRYPTION;
    saved_mcp = process.env.PERSONALFLOW_MCP;
    process.env.DATABASE_ENCRYPTION = 'false';
    delete process.env.PERSONALFLOW_MCP;
    tmp_dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-vec-ensure-'));
    db_path = path.join(tmp_dir, 'database.db');
  });

  afterEach(() => {
    process.chdir(repo_cwd);
    if (saved_encryption === undefined) delete process.env.DATABASE_ENCRYPTION;
    else process.env.DATABASE_ENCRYPTION = saved_encryption;
    if (saved_mcp === undefined) delete process.env.PERSONALFLOW_MCP;
    else process.env.PERSONALFLOW_MCP = saved_mcp;
    vi.restoreAllMocks();
    fs.rmSync(tmp_dir, { recursive: true, force: true });
  });

  it('recreates a table missing behind recorded vec migrations, then the startup backfill fills it', async () => {
    await seedRecordedButMissing();

    const raw = openFileDb(db_path, false);
    const recorded = (
      raw
        .prepare(
          'SELECT name FROM migrations WHERE name IN (?, ?) ORDER BY name'
        )
        .all(...VEC_MIGRATIONS) as Array<{ name: string }>
    ).map((row) => row.name);
    expect(recorded).toEqual(VEC_MIGRATIONS);
    expect(vecTableSql(raw)).toBeNull();
    // An entity with an embedding written while vector search was off.
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at, embedding)
         VALUES (?, 'Contact', 'Ada Lovelace', '{}', 1, datetime('now'), datetime('now'), ?)`
      )
      .run('ent-ada', embedding(0.3));
    raw.close();

    // Next launch with the extension: no migration is pending, yet the table
    // must appear.
    const info = vi.spyOn(logger, 'info');
    const second = new MainDatabaseService(db_path);
    await second.initialize();
    try {
      expect(info).toHaveBeenCalledWith('No pending migrations');
      expect(vecTableSql(second.db)).toBe(
        'CREATE VIRTUAL TABLE vec_entities\n      USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)'
      );

      // The existing startup backfill (RepositoryManager.initialize) fills it.
      const repositories = new RepositoryManager(second);
      await repositories.initialize();
      expect(repositories.getVectorRepository()).not.toBeNull();
      expect(
        second.db
          .prepare('SELECT entity_id, is_current FROM vec_entities')
          .all()
      ).toEqual([{ entity_id: 'ent-ada', is_current: 1 }]);
    } finally {
      await second.close();
    }
  });

  it('opens without the extension, logs the degraded state once, and creates no table', async () => {
    await seedRecordedButMissing();
    const warn = vi.spyOn(logger, 'warn');

    // The loader resolves vec0 under <cwd>/node_modules (no resourcesPath
    // under plain Node), so an empty cwd is a genuine "extension not found".
    // Migrations also resolve from cwd and find none — the file is already
    // fully migrated, so that matches a launch where none are pending.
    process.chdir(tmp_dir);
    const service = new MainDatabaseService(db_path);
    await expect(service.initialize()).resolves.toBeUndefined();
    process.chdir(repo_cwd);
    try {
      expect(
        warn.mock.calls.some(([message]) =>
          String(message).includes('sqlite-vec extension not found')
        )
      ).toBe(true);
      expect(vecTableSql(service.db)).toBeNull();
      const degraded = warn.mock.calls.filter(([message]) =>
        String(message).includes('sqlite-vec not loaded')
      );
      expect(degraded).toHaveLength(1);
    } finally {
      await service.close();
    }
  });
});
