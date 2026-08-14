/**
 * Integration test: Story 56.2 — asOf(date) employment queries.
 *
 * Builds the schema via the REAL migration chain (so the 56.1 generated columns
 * `works_at_start_date`/`works_at_end_date` + partial index exist — the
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
import { EMPLOYMENT_ASOF_PREDICATE } from '../../../src/services/kg/relationship/RelationshipQueryService';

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

  it('boundary: asOf the exact stint START day includes the stint (inclusive start)', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    await createWorksAt('jane', 'acme', {
      title: 'Engineer',
      start_date: '2020-01-01',
      end_date: '2022-06-30',
      is_current: false,
    });

    // Predicate semantics: the start bound is padded to end-of-day
    // (`works_at_start_date <= '2020-01-01T23:59:59.999Z'`), so a stint is
    // active from its very first calendar day — INCLUSIVE start.
    const startDay = await facade.employerAsOf('jane', '2020-01-01');
    expect(startDay.success).toBe(true);
    expect(startDay.data!.map((e) => e.company_name)).toEqual(['CompanyA']);
  });

  it('boundary: asOf the exact full-ISO END day still includes the stint (inclusive end)', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    await createWorksAt('jane', 'acme', {
      title: 'Engineer',
      start_date: '2020-01-01',
      end_date: '2022-06-30',
      is_current: false,
    });

    // Predicate semantics: `COALESCE(works_at_end_date, valid_to) >= date`
    // ('2022-06-30' >= '2022-06-30') — the last day of a stint counts as still
    // employed — INCLUSIVE end.
    const endDay = await facade.employerAsOf('jane', '2022-06-30');
    expect(endDay.success).toBe(true);
    expect(endDay.data!.map((e) => e.company_name)).toEqual(['CompanyA']);
  });

  it('boundary: on a rotation HANDOVER day (inclusive end + same-day start) BOTH employers are reported', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('globex', 'Company', 'CompanyB');
    await createWorksAt('jane', 'acme', {
      start_date: '2020-01-01',
      end_date: '2022-06-30',
      is_current: false,
    });
    await createWorksAt('jane', 'globex', {
      start_date: '2022-06-30',
      is_current: true,
    });

    // PINNED CURRENT BEHAVIOR (not necessarily the final product decision):
    // the end bound is inclusive (old job's last day counts) AND the start
    // bound is inclusive (new job's first day counts), so on the handover day
    // the query reports BOTH stints — a genuine one-day overlap, ordered by
    // works_at_start_date DESC (newest first). If the product later decides a
    // handover day belongs to exactly one employer, this pin forces that
    // decision to be made consciously (change the predicate AND this test).
    const handover = await facade.employerAsOf('jane', '2022-06-30');
    expect(handover.success).toBe(true);
    expect(handover.data!.map((e) => e.company_name)).toEqual([
      'CompanyB',
      'CompanyA',
    ]);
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
    // No start_date → generated works_at_start_date is NULL (ADR-015 excludes
    // dateless rows from point-in-time answers).
    await createWorksAt('jane', 'acme', { title: 'Advisor' });

    const res = await facade.employerAsOf('jane', '2021-01-01');
    expect(res.success).toBe(true);
    expect(res.data).toEqual([]);
  });

  it('reads the LinkedIn-capture `job_title` vocabulary (not just `title`)', async () => {
    insertEntity('bob', 'Contact', 'Bob');
    insertEntity('initech', 'Company', 'Initech');
    // The capture path writes `job_title`; CompanyRelationManager writes `title`.
    await createWorksAt('bob', 'initech', {
      job_title: 'Consultant',
      start_date: '2018-03-01',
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

  it('window overlap: a contact whose employment STARTS inside the period is included', async () => {
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('jane', 'Contact', 'Jane');
    // Jane starts mid-window (2021-08-01) and is still there.
    await createWorksAt('jane', 'acme', {
      start_date: '2021-08-01',
      is_current: true,
    });

    // Interval-overlap semantics (start <= periodEnd AND end >= periodStart):
    // a stint that begins INSIDE [2021-01-01, 2021-12-31] overlaps the window
    // even though it was not active on the window's start date.
    const window = await facade.contactsAtCompany(
      'acme',
      '2021-01-01',
      '2021-12-31'
    );
    expect(window.success).toBe(true);
    expect(window.data!.map((c) => c.contact_name)).toEqual(['Jane']);
  });

  it('D1: a contact whose works_at was ended via endRelation (column) is still listed within tenure', async () => {
    insertEntity('acme', 'Company', 'CompanyA');
    insertEntity('jane', 'Contact', 'Jane');
    const created = await facade.createRelation({
      from: 'jane',
      to: 'acme',
      type: 'works_at',
      properties: { start_date: '2020-01-01', is_current: true },
    });
    // Column-only lifecycle end (works_at_end_date stays NULL, valid_to set).
    await facade.endRelation(created.data!.id, '2022-06-30');

    // Within tenure → Jane is listed (COALESCE(end, valid_to) covers her).
    const during = await facade.contactsAtCompany('acme', '2021-06-01');
    expect(during.data!.map((c) => c.contact_name)).toEqual(['Jane']);

    // After valid_to → not listed.
    const after = await facade.contactsAtCompany('acme', '2023-01-01');
    expect(after.data).toEqual([]);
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

    // EXPLAIN the relations access of the employerAsOf shape — using the REAL
    // shipped predicate constant so the pinned plan tracks the actual query
    // (not a hand-copied, pre-COALESCE WHERE string that can silently drift).
    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT r.id FROM relations r
         WHERE r.from_entity_id = ?
           AND ${EMPLOYMENT_ASOF_PREDICATE}`
      )
      .all('jane', '2021-01-01', '2021-01-01', '2021-01-01') as Array<{
      detail: string;
    }>;
    const detail = plan.map((p) => p.detail).join(' | ');
    // Pin the ACCEPTABLE index family by name (not just "some index"): the
    // employment asOf shape must be driven by a relations entity/type/date
    // index, not e.g. an unrelated autoindex that happens to exist.
    expect(detail).toMatch(
      /USING INDEX idx_relations_(bidirectional|employment_dates|from_type|to_type)\w*/
    );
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
           AND ${EMPLOYMENT_ASOF_PREDICATE}`
      )
      .all('acme', '2021-01-01', '2021-01-01', '2021-01-01') as Array<{
      detail: string;
    }>;
    const detail = plan.map((p) => p.detail).join(' | ');
    // Same named-index-family pin as the employerAsOf plan test above.
    expect(detail).toMatch(
      /USING INDEX idx_relations_(bidirectional|employment_dates|from_type|to_type)\w*/
    );
    expect(detail).not.toMatch(/SCAN relations(?! USING)/);
  });
});

describe('Story 56.2: review fixes (D1 is_current guard, D4 date boundaries)', () => {
  it('D1: a works_at ended via endRelation (column) is active within [start, valid_to] and excluded after', async () => {
    insertEntity('jane', 'Contact', 'Jane');
    insertEntity('acme', 'Company', 'Acme');
    const created = await facade.createRelation({
      from: 'jane',
      to: 'acme',
      type: 'works_at',
      properties: { start_date: '2020-01-01', is_current: true },
    });
    // End it the generic-lifecycle way (the LinkedIn/Apple rotation path): sets
    // the valid_to + is_current COLUMNS, never the properties JSON the generated
    // works_at_end_date reads — so works_at_end_date stays NULL. The predicate
    // coalesces to valid_to to recover the genuine tenure end.
    await facade.endRelation(created.data!.id, '2022-06-30');

    // Within tenure → returned (previously dropped from EVERY asOf answer by
    // the unconditional is_current = 1 guard — the data-loss-from-query bug).
    const during = await facade.employerAsOf('jane', '2021-06-01');
    expect(during.success).toBe(true);
    expect(during.data!.map((e) => e.company_name)).toEqual(['Acme']);
    // And it is labelled with its REAL end (the valid_to column, surfaced via
    // the SELECT's COALESCE) and is_current:false — not the misleading
    // "ongoing" (end_date null / is_current true) the raw JSON column gave.
    expect(during.data![0].end_date).toBe('2022-06-30');
    expect(during.data![0].is_current).toBe(false);

    // After the lifecycle end (valid_to) → excluded, despite JSON end = NULL.
    const after = await facade.employerAsOf('jane', '2023-01-01');
    expect(after.success).toBe(true);
    expect(after.data).toEqual([]);
  });

  it('D4: a year-only end keeps the job active through its final year (legacy data)', async () => {
    insertEntity('bob', 'Contact', 'Bob');
    insertEntity('globex', 'Company', 'Globex');
    // Year-only dates are rejected by the validated write path, so legacy/mixed
    // rows are inserted raw here to exercise the query's year-only handling.
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
       VALUES ('r-year', 'bob', 'globex', 'works_at', ?, 1)`
    ).run(
      JSON.stringify({
        start_date: '2020',
        end_date: '2022',
        is_current: false,
      })
    );
    const mid2022 = await facade.employerAsOf('bob', '2022-06-01');
    expect(mid2022.data!.map((e) => e.company_name)).toEqual(['Globex']);
  });

  it('D4: a full-ISO start is visible on its own calendar day', async () => {
    insertEntity('carol', 'Contact', 'Carol');
    insertEntity('initech', 'Company', 'Initech');
    await createWorksAt('carol', 'initech', {
      start_date: '2026-07-13T09:12:34.567Z',
      is_current: true,
    });
    const sameDay = await facade.employerAsOf('carol', '2026-07-13');
    expect(sameDay.data!.map((e) => e.company_name)).toEqual(['Initech']);
  });
});
