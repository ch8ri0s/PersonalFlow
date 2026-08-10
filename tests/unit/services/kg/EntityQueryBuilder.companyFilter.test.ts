// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts-page company filter (`?company=` URL param) on the LIVE query path
 * (`EntityQueryBuilder` over `entities` + a `works_at` relation subquery).
 * Uses a real in-memory SQLite DB (like EntityQueryBuilder.staleness.test) so
 * the emitted SQL is exercised end-to-end.
 *
 * Semantics under test (reused from company:getContacts / queryRelations):
 * - match = works_at relation ROW with is_current = 1 to the company
 * - relation-row soft delete (is_current = 0) excludes the contact
 * - employment CURRENCY (relation properties.is_current = false) does NOT
 *   exclude — former employees still match, like the company detail tab
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

const COMPANY_X = 'company-x';
const COMPANY_Y = 'company-y';

function createDb(): Database.Database {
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
      updated_by TEXT,
      last_verified_at DATETIME
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties JSON,
      is_current INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    );
  `);

  const insertEntity = realDb.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, ?, ?, '{}', 1)`
  );
  insertEntity.run(COMPANY_X, 'Company', 'X Corp');
  insertEntity.run(COMPANY_Y, 'Company', 'Y Corp');
  insertEntity.run('c-employed', 'Contact', 'Ann Employed');
  insertEntity.run('c-elsewhere', 'Contact', 'Bob Elsewhere');
  insertEntity.run('c-nowhere', 'Contact', 'Cid Nowhere');
  insertEntity.run('c-softdeleted-rel', 'Contact', 'Del SoftRel');
  insertEntity.run('c-former', 'Contact', 'Eve Former');

  const insertRel = realDb.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, 'works_at', ?, ?)`
  );
  // Active current employment at X.
  insertRel.run('r1', 'c-employed', COMPANY_X, '{"is_current":true}', 1);
  // Employed at a DIFFERENT company.
  insertRel.run('r2', 'c-elsewhere', COMPANY_Y, '{"is_current":true}', 1);
  // Relation ROW soft-deleted (is_current=0) — must NOT match.
  insertRel.run('r3', 'c-softdeleted-rel', COMPANY_X, '{"is_current":true}', 0);
  // FORMER employment (properties.is_current=false) but row still current —
  // MUST match (company-tab include_former semantics).
  insertRel.run('r4', 'c-former', COMPANY_X, '{"is_current":false}', 1);
  return realDb;
}

describe('EntityQueryBuilder — company_id filter (contacts-page company filter)', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;

  beforeAll(() => {
    realDb = createDb();
    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => realDb.close());

  it('buildWhereClause emits a parameterized works_at EXISTS subquery (id bound, not interpolated)', () => {
    const { sql, params } = (builder as any).buildWhereClause({
      type: 'Contact',
      company_id: COMPANY_X,
    });
    expect(sql).toContain('EXISTS');
    expect(sql).toContain("r.relation_type = 'works_at'");
    expect(sql).toContain('r.is_current = 1');
    expect(sql).toContain('r.to_entity_id = ?');
    expect(params).toContain(COMPANY_X);
    expect(sql).not.toContain(COMPANY_X);
  });

  it('returns only contacts with a current works_at relation row to the company', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Contact',
      company_id: COMPANY_X,
    });
    expect(result.success).toBe(true);
    const ids = result.data!.entities.map((e: any) => e.id).sort();
    // c-employed (active) + c-former (former employment, row still current).
    // Excludes: c-elsewhere (other company), c-nowhere (no relation),
    // c-softdeleted-rel (relation row is_current=0).
    expect(ids).toEqual(['c-employed', 'c-former']);
  });

  it('does not match Company entities themselves (type filter still applies)', async () => {
    const result = await builder.buildEntityQuery({
      type: 'Contact',
      company_id: COMPANY_Y,
    });
    expect(result.success).toBe(true);
    expect(result.data!.entities.map((e: any) => e.id)).toEqual([
      'c-elsewhere',
    ]);
  });

  it('countEntities returns the filtered total (pagination meta.total)', async () => {
    const result = await builder.countEntities({
      type: 'Contact',
      company_id: COMPANY_X,
    });
    expect(result.success).toBe(true);
    expect(result.data).toBe(2);
  });

  it('omitting company_id leaves the query unfiltered (all 5 contacts)', async () => {
    const result = await builder.countEntities({ type: 'Contact' });
    expect(result.success).toBe(true);
    expect(result.data).toBe(5);
  });
});
