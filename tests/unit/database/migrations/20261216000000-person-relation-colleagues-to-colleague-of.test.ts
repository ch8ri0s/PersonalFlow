// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test: 20261216000000-person-relation-colleagues-to-colleague-of
 * (Story 95.1).
 *
 * up() renames legacy `colleagues` relations to `colleague_of`, keeping id,
 * properties and dates. A legacy row whose fact is already held by a live
 * `colleague_of` row (same direction, or the current reverse) is soft-deleted
 * first, so the rename never trips `idx_relations_unique_active`. A second
 * run is a no-op; unrelated rows are untouched.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261216000000-person-relation-colleagues-to-colleague-of';

type DatabaseInstance = BetterSqlite3Ciphers.Database;

const CREATED = '2025-03-04 05:06:07';
const UPDATED = '2025-04-05 06:07:08';

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:') as unknown as DatabaseInstance;
  db.exec(`
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_from DATETIME,
      valid_to DATETIME
    );
    CREATE UNIQUE INDEX idx_relations_unique_active
      ON relations(from_entity_id, to_entity_id, relation_type)
      WHERE deleted_at IS NULL;
  `);
  return db;
}

function rel(
  db: DatabaseInstance,
  row: {
    id: string;
    from: string;
    to: string;
    type: string;
    isCurrent?: number;
    deletedAt?: string | null;
    properties?: Record<string, unknown>;
  }
): void {
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties,
        created_at, updated_at, deleted_at, is_current, valid_from, valid_to)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(
    row.id,
    row.from,
    row.to,
    row.type,
    JSON.stringify(row.properties ?? {}),
    CREATED,
    UPDATED,
    row.deletedAt ?? null,
    row.isCurrent ?? 1,
    CREATED
  );
}

function get(db: DatabaseInstance, id: string) {
  return db.prepare('SELECT * FROM relations WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
}

function all(db: DatabaseInstance) {
  return db.prepare('SELECT * FROM relations ORDER BY id').all();
}

describe('Migration: 20261216000000-person-relation-colleagues-to-colleague-of', () => {
  it('renames a legacy row in place, keeping id, properties and dates', () => {
    const db = createTestDatabase();
    rel(db, {
      id: 'r1',
      from: 'a',
      to: 'b',
      type: 'colleagues',
      properties: { context: 'Acme' },
    });

    up(db);

    expect(get(db, 'r1')).toEqual({
      id: 'r1',
      from_entity_id: 'a',
      to_entity_id: 'b',
      relation_type: 'colleague_of',
      properties: JSON.stringify({ context: 'Acme' }),
      created_at: CREATED,
      updated_at: UPDATED,
      deleted_at: null,
      is_current: 1,
      valid_from: CREATED,
      valid_to: null,
    });
  });

  it('soft-deletes a legacy row whose same-direction colleague_of is live', () => {
    const db = createTestDatabase();
    rel(db, { id: 'legacy', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, { id: 'kept', from: 'a', to: 'b', type: 'colleague_of' });

    up(db);

    const legacy = get(db, 'legacy');
    expect(legacy.deleted_at).not.toBeNull();
    expect(legacy.is_current).toBe(0);
    expect(get(db, 'kept')).toMatchObject({
      relation_type: 'colleague_of',
      deleted_at: null,
      is_current: 1,
      updated_at: UPDATED,
    });
  });

  it('soft-deletes the legacy row even when the same-direction colleague_of has ended (unique index ignores is_current)', () => {
    const db = createTestDatabase();
    rel(db, { id: 'legacy', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, {
      id: 'ended',
      from: 'a',
      to: 'b',
      type: 'colleague_of',
      isCurrent: 0,
    });

    expect(() => up(db)).not.toThrow();
    expect(get(db, 'legacy').deleted_at).not.toBeNull();
  });

  it('soft-deletes a legacy row whose reverse colleague_of is current', () => {
    const db = createTestDatabase();
    rel(db, { id: 'legacy', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, { id: 'reverse', from: 'b', to: 'a', type: 'colleague_of' });

    up(db);

    expect(get(db, 'legacy').deleted_at).not.toBeNull();
    expect(get(db, 'reverse').deleted_at).toBeNull();
  });

  it('renames when the reverse colleague_of has ended (not current)', () => {
    const db = createTestDatabase();
    rel(db, { id: 'legacy', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, {
      id: 'reverse',
      from: 'b',
      to: 'a',
      type: 'colleague_of',
      isCurrent: 0,
    });

    up(db);

    expect(get(db, 'legacy')).toMatchObject({
      relation_type: 'colleague_of',
      deleted_at: null,
    });
  });

  it('keeps an existing legacy reverse pair (both renamed, neither deleted)', () => {
    const db = createTestDatabase();
    rel(db, { id: 'ab', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, { id: 'ba', from: 'b', to: 'a', type: 'colleagues' });

    up(db);

    for (const id of ['ab', 'ba']) {
      expect(get(db, id)).toMatchObject({
        relation_type: 'colleague_of',
        deleted_at: null,
        is_current: 1,
      });
    }
  });

  it('leaves unrelated rows untouched', () => {
    const db = createTestDatabase();
    rel(db, { id: 'w', from: 'a', to: 'co', type: 'works_at' });
    rel(db, { id: 'k', from: 'a', to: 'b', type: 'knows' });
    rel(db, { id: 'c', from: 'a', to: 'b', type: 'colleague_of' });
    const before = all(db);

    up(db);

    expect(all(db)).toEqual(before);
  });

  it('is a no-op on a second run', () => {
    const db = createTestDatabase();
    rel(db, { id: 'r1', from: 'a', to: 'b', type: 'colleagues' });
    rel(db, { id: 'legacy', from: 'c', to: 'd', type: 'colleagues' });
    rel(db, { id: 'reverse', from: 'd', to: 'c', type: 'colleague_of' });

    up(db);
    const afterFirst = all(db);
    up(db);

    expect(all(db)).toEqual(afterFirst);
    expect(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM relations WHERE relation_type = 'colleagues'"
        )
        .get()
    ).toEqual({ n: 0 });
  });

  it('down() is a no-op', () => {
    const db = createTestDatabase();
    rel(db, { id: 'r1', from: 'a', to: 'b', type: 'colleague_of' });
    const before = all(db);
    down();
    expect(all(db)).toEqual(before);
  });
});
