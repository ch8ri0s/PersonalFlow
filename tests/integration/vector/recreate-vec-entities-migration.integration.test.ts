// SPDX-License-Identifier: EUPL-1.2
/**
 * Forward-fix migration 20261113000000-recreate-vec-entities-table.
 *
 * Packaged installs ran 20260520000000 while sqlite-vec failed to load, so it
 * was recorded as executed without creating vec_entities. This migration must
 * create the table once the extension loads, keep existing rows when the
 * table is already there, and stay a no-op without the extension.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import * as sqliteVec from 'sqlite-vec';
import type BetterSqlite3 from 'better-sqlite3';
import { getDatabaseConstructor } from '../../../src/database/sqliteLoader';
import { up as recreateUp } from '../../../src/database/migrations/20261113000000-recreate-vec-entities-table';
import { up as originalUp } from '../../../src/database/migrations/20260520000000-create-vec-entities-table';

type Db = BetterSqlite3.Database;

function vecTableExists(db: Db): boolean {
  return (
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'vec_entities'"
      )
      .get() !== undefined
  );
}

function openDb(with_vec: boolean): Db {
  const Database = getDatabaseConstructor();
  const db = new Database(':memory:');
  if (with_vec) sqliteVec.load(db);
  return db;
}

describe('20261113000000-recreate-vec-entities-table', () => {
  let db: Db | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
    vi.restoreAllMocks();
  });

  it('creates vec_entities when the original migration ran without the extension', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Packaged install before the loader fix: extension absent at migration time.
    const before = openDb(false);
    await originalUp(before as never);
    expect(vecTableExists(before)).toBe(false);
    before.close();

    // Next launch with the fixed loader: extension present, table still absent.
    db = openDb(true);
    expect(vecTableExists(db)).toBe(false);

    await recreateUp(db as never);

    expect(vecTableExists(db)).toBe(true);
    db.prepare(
      'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
    ).run('e1', Buffer.from(new Float32Array(384).fill(0.1).buffer), BigInt(1));
    const hit = db
      .prepare(
        'SELECT entity_id FROM vec_entities WHERE embedding MATCH ? AND k = 1 AND is_current = 1'
      )
      .get(Buffer.from(new Float32Array(384).fill(0.1).buffer)) as {
      entity_id: string;
    };
    expect(hit.entity_id).toBe('e1');
  });

  it('keeps an existing vec_entities table and its rows', async () => {
    db = openDb(true);
    await originalUp(db as never);
    db.prepare(
      'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
    ).run(
      'kept',
      Buffer.from(new Float32Array(384).fill(0.2).buffer),
      BigInt(1)
    );

    await recreateUp(db as never);

    const row = db.prepare('SELECT COUNT(*) AS c FROM vec_entities').get() as {
      c: number;
    };
    expect(row.c).toBe(1);
  });

  it('is a no-op (does not throw) when the extension is not loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    db = openDb(false);

    await expect(recreateUp(db as never)).resolves.toBeUndefined();

    expect(vecTableExists(db)).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('[recreate-vec-entities]'),
      expect.any(String)
    );
  });
});
