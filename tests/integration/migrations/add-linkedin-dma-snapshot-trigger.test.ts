// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: Story 59.4 `trigger` column + `linkedin_dma_lifecycle_events`
 * table migration. Mirrors `add-linkedin-dma-snapshots.test.ts`'s style.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { up as upSnapshots } from '../../../src/database/migrations/20260717000000-add-linkedin-dma-snapshots';
import {
  up,
  down,
} from '../../../src/database/migrations/20260718000000-add-linkedin-dma-snapshot-trigger';

const SNAPSHOTS_TABLE = 'linkedin_dma_snapshots';
const EVENTS_TABLE = 'linkedin_dma_lifecycle_events';

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`)
    .get(name);
  return !!row;
}

function columnExists(
  db: Database.Database,
  table: string,
  column: string
): boolean {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return columns.some((c) => c.name === column);
}

function indexExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name=?`)
    .get(name);
  return !!row;
}

describe('add-linkedin-dma-snapshot-trigger migration', () => {
  let db: Database.Database;

  beforeEach(async () => {
    db = new Database(':memory:');
    // Depends on the 59.2 table existing first (this migration ALTERs it).
    await upSnapshots(db);
  });

  afterEach(() => {
    db?.close();
  });

  it('adds the trigger column (defaulting to manual) and creates the lifecycle events table on up()', async () => {
    expect(columnExists(db, SNAPSHOTS_TABLE, 'trigger')).toBe(false);
    expect(tableExists(db, EVENTS_TABLE)).toBe(false);

    await up(db);

    expect(columnExists(db, SNAPSHOTS_TABLE, 'trigger')).toBe(true);
    expect(tableExists(db, EVENTS_TABLE)).toBe(true);
    expect(
      indexExists(db, 'idx_linkedin_dma_lifecycle_events_created_at')
    ).toBe(true);

    db.prepare(
      `INSERT INTO linkedin_dma_snapshots (id, pulled_at, status, created_at, started_at) VALUES (?, ?, 'in_progress', ?, ?)`
    ).run('snap-1', Date.now(), Date.now(), Date.now());
    const row = db
      .prepare(`SELECT "trigger" FROM linkedin_dma_snapshots WHERE id = ?`)
      .get('snap-1') as { trigger: string };
    expect(row.trigger).toBe('manual');
  });

  it('up() is idempotent (safe to run twice)', async () => {
    await up(db);
    await expect(up(db)).resolves.not.toThrow();
    expect(columnExists(db, SNAPSHOTS_TABLE, 'trigger')).toBe(true);
    expect(tableExists(db, EVENTS_TABLE)).toBe(true);
  });

  it('accepts a manual or scheduled trigger value', async () => {
    await up(db);
    const insert = db.prepare(
      `INSERT INTO linkedin_dma_snapshots (id, pulled_at, status, created_at, started_at, "trigger") VALUES (?, ?, 'complete', ?, ?, ?)`
    );
    expect(() =>
      insert.run('id-manual', Date.now(), Date.now(), Date.now(), 'manual')
    ).not.toThrow();
    expect(() =>
      insert.run(
        'id-scheduled',
        Date.now(),
        Date.now(),
        Date.now(),
        'scheduled'
      )
    ).not.toThrow();
  });

  it('inserts and reads lifecycle events', async () => {
    await up(db);
    db.prepare(
      `INSERT INTO linkedin_dma_lifecycle_events (id, event, detail, created_at) VALUES (?, ?, ?, ?)`
    ).run('evt-1', 'consent_revoked', null, Date.now());

    const row = db
      .prepare(`SELECT * FROM linkedin_dma_lifecycle_events WHERE id = ?`)
      .get('evt-1') as { event: string; detail: string | null };
    expect(row.event).toBe('consent_revoked');
    expect(row.detail).toBeNull();
  });

  it('down() drops the lifecycle events table and the trigger column', async () => {
    await up(db);
    await down(db);

    expect(tableExists(db, EVENTS_TABLE)).toBe(false);
    expect(columnExists(db, SNAPSHOTS_TABLE, 'trigger')).toBe(false);
  });

  it('down() is idempotent (safe to run twice)', async () => {
    await up(db);
    await down(db);
    await expect(down(db)).resolves.not.toThrow();
  });
});
