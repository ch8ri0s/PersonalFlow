/**
 * Integration test: Story 56.2 — asOf(date) employment queries.
 *
 * Builds the schema via the REAL migration chain (so the 56.1 generated columns
 * `employment_start_date`/`employment_end_date` + partial index exist — the
 * hand-rolled KG_SCHEMA fixtures do NOT have them), then exercises
 * `RelationshipServiceFacade.employerAsOf` / `contactsAtCompany`.
 *
 * The rotated fixture (AC3) is built through the REAL relation write path
 * (`facade.createRelation`, which flows to RelationDatabaseHelper.insert), not
 * raw-row seeding — so the generated columns are computed from the same
 * `properties` JSON the app actually writes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import { createRelationshipServiceFacade } from '../../helpers/facade-factory';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';

type DatabaseInstance = BetterSqlite3.Database;

let db: DatabaseInstance;
let facade: RelationshipServiceFacade;

function insertEntity(id: string, type: string, name: string): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, '{}', 1)`
  ).run(id, type, name);
}

async function createWorksAt(
  contactId: string,
  companyId: string,
  properties: Record<string, unknown>
): Promise<void> {
  const res = await facade.createRelation({
    from: contactId,
    to: companyId,
    type: 'works_at',
    properties,
  });
  if (!res.success) {
    throw new Error(`createRelation failed: ${JSON.stringify(res.error)}`);
  }
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  facade = createRelationshipServiceFacade(db as never);
  await facade.initialize();
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('Story 56.2: employerAsOf', () => {
  it('AC3: returns the right employer for a date in each rotation window', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('globex', 'Company', 'CompanyB');

    // Rotation via the real write path: an ended role, then the current one.
    await createWorksAt('jane', 'acme', {
      title: 'Engineer',
      start_date: '2020-01-01',
      end_date: '2022-06-30',
      is_current: false,
    });
    await createWorksAt('jane', 'globex', {
      title: 'Staff Engineer',
      start_date: '2022-06-30',
      is_current: true,
    });

    const mid2021 = await facade.employerAsOf('jane', '2021-06-01');
    expect(mid2021.success).toBe(true);
    expect(mid2021.data!.map((e) => e.company_name)).toEqual(['CompanyA']);
    expect(mid2021.data![0].job_title).toBe('Engineer');
    expect(mid2021.data![0].is_current).toBe(false);

    const mid2023 = await facade.employerAsOf('jane', '2023-06-01');
    expect(mid2023.data!.map((e) => e.company_name)).toEqual(['CompanyB']);
    expect(mid2023.data![0].is_current).toBe(true);
    expect(mid2023.data![0].end_date).toBeNull();
  });

  it('AC6: a date before the first job returns empty (not an error)', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      end_date: '2022-06-30',
    });

    const before = await facade.employerAsOf('jane', '2019-01-01');
    expect(before.success).toBe(true);
    expect(before.data).toEqual([]);
  });

  it('AC6: a contact with no works_at returns empty', async () => {
    insertEntity('loner', 'Contact', 'Loner');
    const res = await facade.employerAsOf('loner', '2021-01-01');
    expect(res.success).toBe(true);
    expect(res.data).toEqual([]);
  });

  it('AC6: a works_at with null start_date is excluded from a point-in-time answer', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    // No start_date / valid_from → generated employment_start_date is NULL.
    await createWorksAt('jane', 'acme', { title: 'Advisor' });

    const res = await facade.employerAsOf('jane', '2021-01-01');
    expect(res.success).toBe(true);
    expect(res.data).toEqual([]);
  });

  it('reads the LinkedIn-capture vocabulary (properties.valid_from) via the 56.1 COALESCE', async () => {
    insertEntity('bob', 'Contact', 'Bob');
    insertEntity('initech', 'Company', 'Initech');
    // LinkedIn-capture path writes properties.valid_from, not start_date.
    await createWorksAt('bob', 'initech', {
      job_title: 'Consultant',
      valid_from: '2018-03-01',
      is_current: true,
    });

    const res = await facade.employerAsOf('bob', '2019-01-01');
    expect(res.data!.map((e) => e.company_name)).toEqual(['Initech']);
    expect(res.data![0].job_title).toBe('Consultant');
    expect(res.data![0].start_date).toBe('2018-03-01');
  });
});

describe('Story 56.2: contactsAtCompany', () => {
  it('returns contacts whose employment was active on the date', async () => {
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('bob', 'Contact', 'Bob');

    // Jane: 2020-2022. Bob: 2021-present. Overlap in 2021.
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      end_date: '2022-01-01',
      is_current: false,
    });
    await createWorksAt('bob', 'acme', {
      start_date: '2021-01-01',
      is_current: true,
    });

    const in2021 = await facade.contactsAtCompany('acme', '2021-06-01');
    expect(in2021.success).toBe(true);
    expect(new Set(in2021.data!.map((c) => c.contact_name))).toEqual(
      new Set(['Jane', 'Bob'])
    );

    // 2023: only Bob still there (Jane ended 2022).
    const in2023 = await facade.contactsAtCompany('acme', '2023-01-01');
    expect(in2023.data!.map((c) => c.contact_name)).toEqual(['Bob']);
  });

  it('period overlap: contacts whose employment overlapped [start,end]', async () => {
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('jane', 'Contact', 'Jane');
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      end_date: '2020-12-31',
      is_current: false,
    });

    // A period fully after Jane left → empty.
    const after = await facade.contactsAtCompany(
      'acme',
      '2021-01-01',
      '2021-12-31'
    );
    expect(after.data).toEqual([]);

    // A period straddling Jane's tenure → Jane.
    const straddle = await facade.contactsAtCompany(
      'acme',
      '2020-06-01',
      '2021-06-01'
    );
    expect(straddle.data!.map((c) => c.contact_name)).toEqual(['Jane']);
  });
});

describe('Story 56.2: index usage (AC2 / NFR-AR5)', () => {
  it('the employerAsOf query is index-backed, not a json_extract full scan', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      is_current: true,
    });

    // EXPLAIN the relations access of the employerAsOf shape.
    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT r.id FROM relations r
         WHERE r.from_entity_id = ?
           AND r.relation_type = 'works_at'
           AND r.deleted_at IS NULL
           AND r.employment_start_date <= ?
           AND (r.employment_end_date IS NULL OR r.employment_end_date >= ?)`
      )
      .all('jane', '2021-01-01', '2021-01-01') as Array<{ detail: string }>;
    const detail = plan.map((p) => p.detail).join(' | ');
    expect(detail).toMatch(/USING INDEX/);
    // Must not be a bare full-table scan of relations.
    expect(detail).not.toMatch(/SCAN relations(?! USING)/);
  });

  it('the contactsAtCompany query is index-backed', async () => {
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('jane', 'Contact', 'Jane');
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      is_current: true,
    });

    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT r.id FROM relations r
         WHERE r.to_entity_id = ?
           AND r.relation_type = 'works_at'
           AND r.deleted_at IS NULL
           AND r.employment_start_date <= ?
           AND (r.employment_end_date IS NULL OR r.employment_end_date >= ?)`
      )
      .all('acme', '2021-01-01', '2021-01-01') as Array<{ detail: string }>;
    const detail = plan.map((p) => p.detail).join(' | ');
    expect(detail).toMatch(/USING INDEX/);
    expect(detail).not.toMatch(/SCAN relations(?! USING)/);
  });
});
