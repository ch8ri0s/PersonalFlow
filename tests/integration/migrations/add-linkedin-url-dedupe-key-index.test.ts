// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test: Story 50.2 LinkedIn URL dedupe-key index migration.
 * Verifies the partial index is created on up() and dropped on down().
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  up,
  down,
} from '../../../src/database/migrations/20260709000000-add-linkedin-url-dedupe-key-index';

const INDEX_NAME = 'idx_entities_dedupe_linkedin_url_key';

function indexExists(db: Database.Database): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name=?`)
    .get(INDEX_NAME);
  return !!row;
}

describe('add-linkedin-url-dedupe-key-index migration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER DEFAULT 1,
        properties JSON
      );
    `);
  });

  afterEach(() => {
    db?.close();
  });

  it('creates the partial index on up() and drops it on down()', async () => {
    expect(indexExists(db)).toBe(false);

    await up(db);
    expect(indexExists(db)).toBe(true);

    await down(db);
    expect(indexExists(db)).toBe(false);
  });

  it('up() is idempotent (IF NOT EXISTS)', async () => {
    await up(db);
    await expect(up(db)).resolves.not.toThrow();
    expect(indexExists(db)).toBe(true);
  });

  it('scopes the partial index to current Contacts (is_current = 1)', async () => {
    await up(db);
    const row = db
      .prepare(`SELECT sql FROM sqlite_master WHERE type='index' AND name=?`)
      .get(INDEX_NAME) as { sql: string };
    expect(row.sql).toMatch(/is_current\s*=\s*1/);
  });
});
