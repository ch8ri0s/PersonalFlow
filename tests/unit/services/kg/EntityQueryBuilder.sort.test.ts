// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';

describe('EntityQueryBuilder — sort field mapping', () => {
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
        updated_by TEXT,
        sort_company_name TEXT GENERATED ALWAYS AS (
          CASE WHEN type IN ('Contact') THEN json_extract(properties, '$.company_name') ELSE NULL END
        ) VIRTUAL,
        sort_job_title TEXT GENERATED ALWAYS AS (
          CASE WHEN type IN ('Contact') THEN json_extract(properties, '$.job_title') ELSE NULL END
        ) VIRTUAL,
        sort_industry TEXT GENERATED ALWAYS AS (
          CASE WHEN type IN ('Company') THEN json_extract(properties, '$.industry') ELSE NULL END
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

    // Insert test contacts with different properties
    const insert = realDb.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    );

    insert.run(
      'c1',
      'Contact',
      'Alice Smith',
      JSON.stringify({
        first_name: 'Alice',
        last_name: 'Smith',
        email: 'alice@example.com',
        job_title: 'Engineer',
        company_name: 'Acme',
      }),
      '2025-01-01T00:00:00Z'
    );

    insert.run(
      'c2',
      'Contact',
      'Bob Jones',
      JSON.stringify({
        first_name: 'Bob',
        last_name: 'Jones',
        email: 'bob@example.com',
        job_title: 'Designer',
        company_name: 'Widget Co',
      }),
      '2025-01-02T00:00:00Z'
    );

    insert.run(
      'c3',
      'Contact',
      'Charlie Brown',
      JSON.stringify({
        first_name: 'Charlie',
        last_name: 'Brown',
        email: 'charlie@example.com',
        job_title: 'Manager',
        company_name: 'Globex',
      }),
      '2025-01-03T00:00:00Z'
    );

    // Insert test companies
    insert.run(
      'co1',
      'Company',
      'Acme',
      JSON.stringify({
        industry: 'Tech',
        website: 'https://acme.com',
      }),
      '2025-02-01T00:00:00Z'
    );

    insert.run(
      'co2',
      'Company',
      'Widget Co',
      JSON.stringify({
        industry: 'Manufacturing',
        website: 'https://widget.co',
      }),
      '2025-02-02T00:00:00Z'
    );

    // Insert relations (employment: company → contact)
    const insertRel = realDb.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current)
       VALUES (?, ?, ?, 'employed_at', 1)`
    );
    insertRel.run('r1', 'co1', 'c1');
    insertRel.run('r2', 'co1', 'c2');
    insertRel.run('r3', 'co2', 'c3');

    db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => {
    db.db.close();
  });

  it('defaults to created_at DESC when no order_by specified', async () => {
    const result = await builder.buildEntityQuery({ type: 'Contact' });
    expect(result.success).toBe(true);
    const names = result.data!.entities.map((e: any) => e.name);
    // Most recent first: Charlie (Jan 3), Bob (Jan 2), Alice (Jan 1)
    expect(names).toEqual(['Charlie Brown', 'Bob Jones', 'Alice Smith']);
  });

  it('sorts by name ASC (direct column)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'name', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const names = result.data!.entities.map((e: any) => e.name);
    expect(names).toEqual(['Alice Smith', 'Bob Jones', 'Charlie Brown']);
  });

  it('falls back to created_at DESC for email (not in ALLOWED_ORDER_COLUMNS)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'email', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const emails = result.data!.entities.map((e: any) => e.properties.email);
    // Falls back to created_at DESC: Charlie (Jan 3), Bob (Jan 2), Alice (Jan 1)
    expect(emails).toEqual([
      'charlie@example.com',
      'bob@example.com',
      'alice@example.com',
    ]);
  });

  it('falls back to created_at DESC for jobTitle (not in ALLOWED_ORDER_COLUMNS)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'jobTitle', order_direction: 'DESC' }
    );
    expect(result.success).toBe(true);
    const titles = result.data!.entities.map(
      (e: any) => e.properties.job_title
    );
    // Falls back to created_at DESC: Charlie=Manager, Bob=Designer, Alice=Engineer
    expect(titles).toEqual(['Manager', 'Designer', 'Engineer']);
  });

  it('falls back to created_at DESC for company (not in ALLOWED_ORDER_COLUMNS)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'company', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const companies = result.data!.entities.map(
      (e: any) => e.properties.company_name
    );
    // Falls back to created_at DESC: Charlie=Globex, Bob=Widget Co, Alice=Acme
    expect(companies).toEqual(['Globex', 'Widget Co', 'Acme']);
  });

  it('falls back to created_at DESC for contact_count (not in ALLOWED_ORDER_COLUMNS)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Company' },
      { order_by: 'contact_count', order_direction: 'DESC' }
    );
    expect(result.success).toBe(true);
    const names = result.data!.entities.map((e: any) => e.name);
    // Falls back to created_at DESC: Widget Co (Feb 2), Acme (Feb 1)
    expect(names).toEqual(['Widget Co', 'Acme']);
  });

  it('falls back to created_at DESC for unknown fields', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'nonexistent_field', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const names = result.data!.entities.map((e: any) => e.name);
    // Default: created_at DESC → Charlie, Bob, Alice
    expect(names).toEqual(['Charlie Brown', 'Bob Jones', 'Alice Smith']);
  });

  it('falls back to created_at DESC for createdAt (camelCase not in ALLOWED_ORDER_COLUMNS)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Contact' },
      { order_by: 'createdAt', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const names = result.data!.entities.map((e: any) => e.name);
    // Falls back to created_at DESC: Charlie (Jan 3), Bob (Jan 2), Alice (Jan 1)
    expect(names).toEqual(['Charlie Brown', 'Bob Jones', 'Alice Smith']);
  });

  it('sorts by industry (company JSON property)', async () => {
    const result = await builder.buildEntityQuery(
      { type: 'Company' },
      { order_by: 'industry', order_direction: 'ASC' }
    );
    expect(result.success).toBe(true);
    const industries = result.data!.entities.map(
      (e: any) => e.properties.industry
    );
    expect(industries).toEqual(['Manufacturing', 'Tech']);
  });
});

describe('EntityQueryBuilder — getEntityNavigation', () => {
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
      `INSERT INTO entities (id, type, name, properties, is_current, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    );

    // Distinct created_at timestamps for the primary ordering scenarios.
    insert.run('c1', 'Contact', 'Alice', '{}', '2025-01-01T00:00:00Z');
    insert.run('c2', 'Contact', 'Bob', '{}', '2025-01-02T00:00:00Z');
    insert.run('c3', 'Contact', 'Charlie', '{}', '2025-01-03T00:00:00Z');

    // Two Contacts sharing one created_at to exercise the id tie-break branch.
    insert.run('t-a', 'Tie', 'TieA', '{}', '2025-03-01T00:00:00Z');
    insert.run('t-b', 'Tie', 'TieB', '{}', '2025-03-01T00:00:00Z');

    db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as any);
  });

  afterAll(() => {
    db.db.close();
  });

  it('Scenario A: infers type from DB for a middle element', async () => {
    const result = await builder.getEntityNavigation('c2');
    expect(result.success).toBe(true);
    expect(result.data!.previousId).toBe('c1');
    expect(result.data!.nextId).toBe('c3');
    expect(result.data!.currentPosition).toBe(2);
    expect(result.data!.totalItems).toBe(3);
  });

  it('Scenario B: explicit type, first element has no previous', async () => {
    const result = await builder.getEntityNavigation('c1', 'Contact' as any);
    expect(result.success).toBe(true);
    expect(result.data!.previousId).toBeUndefined();
    expect(result.data!.nextId).toBe('c2');
    expect(result.data!.currentPosition).toBe(1);
    expect(result.data!.totalItems).toBe(3);
  });

  it('Scenario C: last element has no next', async () => {
    const result = await builder.getEntityNavigation('c3', 'Contact' as any);
    expect(result.success).toBe(true);
    expect(result.data!.nextId).toBeUndefined();
    expect(result.data!.previousId).toBe('c2');
    expect(result.data!.currentPosition).toBe(3);
    expect(result.data!.totalItems).toBe(3);
  });

  it('Scenario D: unknown id with no type returns early null-shape', async () => {
    const result = await builder.getEntityNavigation('does-not-exist');
    expect(result.success).toBe(true);
    expect(result.data!.previousId).toBeUndefined();
    expect(result.data!.nextId).toBeUndefined();
    expect(result.data!.currentPosition).toBeUndefined();
    expect(result.data!.totalItems).toBeUndefined();
  });

  it('Scenario E: tie-break on equal created_at uses id secondary sort', async () => {
    // t-a and t-b share created_at; from t-a, next must be t-b (id >),
    // and from t-b, previous must be t-a (id <).
    const fromA = await builder.getEntityNavigation('t-a', 'Tie' as any);
    expect(fromA.success).toBe(true);
    expect(fromA.data!.nextId).toBe('t-b');
    expect(fromA.data!.previousId).toBeUndefined();

    const fromB = await builder.getEntityNavigation('t-b', 'Tie' as any);
    expect(fromB.success).toBe(true);
    expect(fromB.data!.previousId).toBe('t-a');
    expect(fromB.data!.nextId).toBeUndefined();
  });
});
