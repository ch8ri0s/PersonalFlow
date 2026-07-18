// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

/**
 * Regression: `findExistingMeeting` (calendar-core) filters Meeting entities
 * by the `externalId` + `calendarAccountId` JSON properties. Keys missing
 * from ALLOWED_JSON_PATHS were silently dropped from the WHERE clause, so the
 * query degraded to `type='Meeting' LIMIT 1` and every synced calendar event
 * collapsed into the first Meeting entity.
 */
describe('EntityQueryBuilder — JSON property filters used by calendar sync', () => {
  let db: any;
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
       VALUES (?, 'Meeting', ?, ?, 1)`
    );
    insert.run(
      'm1',
      'Standup',
      JSON.stringify({ externalId: 'evt-1', calendarAccountId: 'acct-a' })
    );
    insert.run(
      'm2',
      'Design review',
      JSON.stringify({ externalId: 'evt-2', calendarAccountId: 'acct-a' })
    );
    insert.run(
      'm3',
      'Other account meeting',
      JSON.stringify({ externalId: 'evt-1', calendarAccountId: 'acct-b' })
    );

    db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => {
    db.db.close();
  });

  it('filters Meetings by externalId', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Meeting',
      properties: { externalId: 'evt-2' },
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e: any) => e.id)).toEqual(['m2']);
  });

  it('filters Meetings by externalId + calendarAccountId together', async () => {
    const result = await builder.buildEntityQuery(
      {
        type: 'Meeting',
        properties: { externalId: 'evt-1', calendarAccountId: 'acct-b' },
      },
      { limit: 1 }
    );
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e: any) => e.id)).toEqual(['m3']);
  });

  it('does not match a Meeting from a different account', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Meeting',
      properties: { externalId: 'evt-2', calendarAccountId: 'acct-b' },
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities).toHaveLength(0);
  });
});
