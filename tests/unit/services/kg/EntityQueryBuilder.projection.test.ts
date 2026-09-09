// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

/**
 * PERF — list paths must not hydrate the `embedding` BLOB.
 *
 * `entities.embedding` is a 768-d float32 vector (~3 KB per row). The contacts
 * page and the graph's lightweight load pull up to 5 000 rows through
 * `buildEntityQuery`, and the lightweight path ships the raw rows over IPC —
 * so `SELECT *` was moving megabytes of vectors nobody read. The projection
 * is discovered from the live schema (`PRAGMA table_xinfo`) so a migration
 * that adds a column keeps flowing through, exactly like `SELECT *` did.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

function makeDb(withEmbedding: boolean) {
  const realDb = new Database(':memory:');
  realDb.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      properties JSON,
      ${withEmbedding ? 'embedding BLOB,' : ''}
      confidence REAL DEFAULT 1.0,
      source TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      is_current INTEGER DEFAULT 1,
      last_interaction_at TEXT,
      sort_company_name TEXT GENERATED ALWAYS AS (
        json_extract(properties, '$.company_name')
      ) VIRTUAL
    )
  `);
  realDb.exec(`
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      deleted_at DATETIME
    )
  `);
  const cols = withEmbedding
    ? '(id, type, name, properties, embedding, last_interaction_at)'
    : '(id, type, name, properties, last_interaction_at)';
  const marks = withEmbedding ? '(?, ?, ?, ?, ?, ?)' : '(?, ?, ?, ?, ?)';
  const insert = realDb.prepare(`INSERT INTO entities ${cols} VALUES ${marks}`);
  const props = JSON.stringify({ first_name: 'Alice', company_name: 'Acme' });
  if (withEmbedding) {
    insert.run(
      'c1',
      'Contact',
      'Alice',
      props,
      Buffer.from(new Float32Array([0.1, 0.2, 0.3]).buffer),
      '2026-01-01T00:00:00Z'
    );
  } else {
    insert.run('c1', 'Contact', 'Alice', props, '2026-01-01T00:00:00Z');
  }
  return realDb;
}

describe('EntityQueryBuilder — embedding projection (PERF)', () => {
  let builder: EntityQueryBuilder;
  let prepareSpy: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    const realDb = makeDb(true);
    prepareSpy = vi.fn((sql: string) => realDb.prepare(sql));
    builder = new EntityQueryBuilder({
      db: realDb,
      prepare: prepareSpy,
    } as any);
  });

  it('omits the embedding BLOB by default but keeps every other column, generated ones included', async () => {
    const result = await builder.buildEntityQuery({ type: 'Contact' });

    expect(result.success).toBe(true);
    const row = result.data!.entities[0] as Record<string, unknown>;
    expect(row.id).toBe('c1');
    expect('embedding' in row).toBe(false);
    expect(row.last_interaction_at).toBe('2026-01-01T00:00:00Z');
    expect(row.sort_company_name).toBe('Acme');
    expect(row.properties).toEqual({
      first_name: 'Alice',
      company_name: 'Acme',
    });
    expect(result.data!.total).toBe(1);
  });

  it('hydrates the embedding when the caller opts in', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { include_embedding: true }
    );

    const row = result.data!.entities[0] as Record<string, unknown>;
    expect(Buffer.isBuffer(row.embedding)).toBe(true);
    expect((row.embedding as Buffer).byteLength).toBe(12);
  });

  it('discovers the column list once per builder, not once per query', async () => {
    prepareSpy.mockClear();
    await builder.buildEntityQuery({ type: 'Contact' });
    await builder.buildEntityQuery({ type: 'Contact' }, { limit: 1 });

    const pragmaCalls = prepareSpy.mock.calls.filter(([sql]) =>
      String(sql).toUpperCase().includes('PRAGMA')
    );
    expect(pragmaCalls).toHaveLength(0);
  });
});

describe('EntityQueryBuilder — embedding projection on a schema without the column', () => {
  it('still lists rows (the projection is schema-driven, not a hardcoded list)', async () => {
    const realDb = makeDb(false);
    const builder = new EntityQueryBuilder({
      db: realDb,
      prepare: (sql: string) => realDb.prepare(sql),
    } as any);

    const result = await builder.buildEntityQuery({ type: 'Contact' });

    expect(result.success).toBe(true);
    const row = result.data!.entities[0] as Record<string, unknown>;
    expect(row.id).toBe('c1');
    expect(row.sort_company_name).toBe('Acme');
  });
});
