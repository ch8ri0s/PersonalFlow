// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

/**
 * Regression: LinkedIn tab / capture-reconcile `findOrCreateCompany` looks
 * up Company entities with `{ type: 'Company', properties: { name } }` and
 * `{ limit: 1 }`. Keys missing from ALLOWED_JSON_PATHS are silently dropped,
 * so the query degraded to the first Company row and every applied employer
 * collapsed onto that company.
 */
describe('EntityQueryBuilder — Company JSON property name filter', () => {
  let db: {
    db: Database.Database;
    prepare: (sql: string) => Database.Statement;
  };
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    const realDb = new Database(':memory:');

    realDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        is_current INTEGER DEFAULT 1,
        created_by TEXT,
        updated_by TEXT
      )
    `);

    const insert = realDb.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Company', ?, ?, 1)`
    );
    insert.run('co-acme', 'Acme', JSON.stringify({ name: 'Acme' }));
    insert.run('co-beta', 'Beta Corp', JSON.stringify({ name: 'Beta Corp' }));
    insert.run('co-other', 'Other', JSON.stringify({ name: 'Other' }));

    db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => {
    db.db.close();
  });

  it('filters Companies by properties.name', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Company',
      properties: { name: 'Beta Corp' },
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e) => e.id)).toEqual(['co-beta']);
  });

  it('does not collapse a name lookup onto the first Company row', async () => {
    const result = await builder.buildEntityQuery(
      {
        type: 'Company',
        properties: { name: 'Beta Corp' },
      },
      { limit: 1 }
    );
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e) => e.id)).toEqual(['co-beta']);
  });

  it('returns no row when no Company has that name', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Company',
      properties: { name: 'Missing Inc' },
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities).toHaveLength(0);
  });
});
