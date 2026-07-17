// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: Story 59.2 `linkedin_dma_snapshots` migration.
 * Mirrors `add-linkedin-url-dedupe-key-index.test.ts`'s style.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  up,
  down,
} from '../../../src/database/migrations/20260717000000-add-linkedin-dma-snapshots';

const TABLE_NAME = 'linkedin_dma_snapshots';

function tableExists(db: Database.Database): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`)
    .get(TABLE_NAME);
  return !!row;
}

function indexExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name=?`)
    .get(name);
  return !!row;
}

describe('add-linkedin-dma-snapshots migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
  });

  afterEach(() => {
    db?.close();
  });

  it('creates the table + both indexes on up() and drops the table on down()', async () => {
    expect(tableExists(db)).toBe(false);

    await up(db);
    expect(tableExists(db)).toBe(true);
    expect(indexExists(db, 'idx_linkedin_dma_snapshots_status')).toBe(true);
    expect(indexExists(db, 'idx_linkedin_dma_snapshots_pulled_at')).toBe(true);

    await down(db);
    expect(tableExists(db)).toBe(false);
  });

  it('up() is idempotent (IF NOT EXISTS)', async () => {
    await up(db);
    await expect(up(db)).resolves.not.toThrow();
    expect(tableExists(db)).toBe(true);
  });

  it('down() is idempotent (IF EXISTS)', async () => {
    await up(db);
    await down(db);
    await expect(down(db)).resolves.not.toThrow();
  });

  it('accepts each valid status value', async () => {
    await up(db);
    const insert = db.prepare(`
      INSERT INTO linkedin_dma_snapshots
        (id, pulled_at, status, created_at, started_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const status of ['in_progress', 'complete', 'failed']) {
      expect(() =>
        insert.run(`id-${status}`, Date.now(), status, Date.now(), Date.now())
      ).not.toThrow();
    }
  });

  it('rejects an invalid status value via the CHECK constraint', async () => {
    await up(db);
    const insert = db.prepare(`
      INSERT INTO linkedin_dma_snapshots
        (id, pulled_at, status, created_at, started_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    expect(() =>
      insert.run('bad-id', Date.now(), 'bogus_status', Date.now(), Date.now())
    ).toThrow();
  });

  it('allows finished_at to be null (in-progress row)', async () => {
    await up(db);
    const now = Date.now();
    expect(() =>
      db
        .prepare(
          `INSERT INTO linkedin_dma_snapshots (id, pulled_at, status, created_at, started_at, finished_at) VALUES (?, ?, 'in_progress', ?, ?, NULL)`
        )
        .run('id-in-progress', now, now, now)
    ).not.toThrow();
    const row = db
      .prepare(`SELECT finished_at FROM linkedin_dma_snapshots WHERE id = ?`)
      .get('id-in-progress') as { finished_at: number | null };
    expect(row.finished_at).toBeNull();
  });
});
