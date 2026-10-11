/**
 * Integration test: Story 56.3 — career-history backfill end-to-end against
 * REAL services (migration-chain DB → real CompanyRelationManager writes →
 * Story 56.2 `employerAsOf` reads the backfilled history).
 *
 * Wiring note: neither the backfill nor CompanyRelationManager is given a
 * TransactionManager here — the inner services (createEntity / createRelation)
 * manage their own transactions, and an outer BEGIN would both nest (no guard)
 * and hide the mid-transaction company entity from the relation validator.
 * Single-transaction atomicity is asserted in the unit test (mocked
 * withTransaction); this test proves the real write path + asOf read-back.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../helpers/facade-factory';
import { CompanyRelationManager } from '../../../src/services/kg/workflows/contactRelation/company/CompanyRelationManager';
import { AISuggestionRepositoryFacade } from '../../../src/repositories/aiSuggestion/AISuggestionRepositoryFacade';
import { ObservationRepository } from '../../../src/repositories/ObservationRepository';
import {
  CareerHistoryBackfillService,
  type BackfillDeps,
} from '../../../src/services/kg/intelligence/linkedin/CareerHistoryBackfillService';

type DatabaseInstance = BetterSqlite3.Database;

let db: DatabaseInstance;
let entityService: ReturnType<typeof createEntityServiceFacade>;
let relationshipService: ReturnType<typeof createRelationshipServiceFacade>;
let backfill: CareerHistoryBackfillService;

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  const dbWrapper = createDatabaseWrapper(db);

  entityService = createEntityServiceFacade(db);
  relationshipService = createRelationshipServiceFacade(db);
  const searchService = createSearchServiceFacade(db);
  await entityService.initialize();
  await relationshipService.initialize();
  await searchService.initialize();
  // Validator ON by default (production polarity): the backfill's dates must
  // survive the real RelationshipValidator (date format, Contact→Company
  // rules) exactly as they would in the shipped write path. Any test that
  // legitimately needs it off must disable it LOCALLY with a comment — a
  // suite-wide disable masked the year-only-date validation blocker once
  // already (HIGH review finding).

  // No TransactionManager wired here: the inner services (createEntity /
  // createRelation) do their own transaction management, and an outer BEGIN
  // would hide the mid-transaction company entity from the relation validator.
  // Single-transaction atomicity is asserted separately by the unit test
  // (mocked withTransaction). This test proves the real write path + asOf
  // read-back.
  const companyRelationManager = new CompanyRelationManager({
    entityService,
    relationshipService,
    searchService,
  });
  const suggestionRepo = new AISuggestionRepositoryFacade(dbWrapper);
  const observationRepo = new ObservationRepository(dbWrapper);

  const deps = {
    companyRelationManager,
    relationshipService,
    suggestionRepo,
    observationRepo,
  } as unknown as BackfillDeps;
  backfill = new CareerHistoryBackfillService(deps);
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

/** Create a contact and return its generated id. */
async function seedContact(name: string): Promise<string> {
  const res = await entityService.createEntity({
    type: 'Contact',
    name,
    data: { first_name: name },
  } as never);
  const id = (res as { data?: { id?: string } }).data?.id;
  if (!id) throw new Error('failed to seed contact');
  return id;
}

describe('Story 56.3: career-history backfill (real services)', () => {
  it('AC1 + Task 6.1: backfilled history is queryable via asOf across years', async () => {
    const jane = await seedContact('Jane');

    const result = await backfill.backfill(
      jane,
      {
        experiences: [
          {
            company: 'Acme',
            title: 'Engineer',
            start_date: '2016',
            end_date: '2019',
          },
          {
            company: 'Globex',
            title: 'Lead',
            start_date: '2019',
            end_date: '2022',
          },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.9 }
    );

    expect(result.created).toBe(2);
    expect(result.conflicts).toBe(0);

    // Story 56.2 asOf reads the backfilled history back.
    const in2017 = await relationshipService.employerAsOf(jane, '2017-06-01');
    expect(in2017.success).toBe(true);
    expect(in2017.data!.map((e) => e.company_name)).toEqual(['Acme']);

    const in2021 = await relationshipService.employerAsOf(jane, '2021-06-01');
    expect(in2021.data!.map((e) => e.company_name)).toEqual(['Globex']);

    // A date before the first job → empty.
    const in2010 = await relationshipService.employerAsOf(jane, '2010-01-01');
    expect(in2010.data).toEqual([]);
  });

  it('AC4: a different-company overlap queues a conflict card and does not overwrite', async () => {
    const bob = await seedContact('Bob');

    // Seed an existing employment at Acme for 2020-2022.
    await backfill.backfill(
      bob,
      {
        experiences: [
          { company: 'Acme', start_date: '2020', end_date: '2022' },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.9 }
    );

    // Now an extraction claims Globex for an overlapping 2021 window.
    const conflictRun = await backfill.backfill(
      bob,
      {
        experiences: [
          { company: 'Globex', start_date: '2021', end_date: '2021' },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.8 }
    );

    expect(conflictRun.conflicts).toBe(1);
    expect(conflictRun.created).toBe(0);

    // A pending relationship suggestion now exists for the conflict.
    const pending = await new AISuggestionRepositoryFacade(
      createDatabaseWrapper(db)
    ).findWithOptions({ status: 'pending', suggestionType: 'relationship' });
    expect(pending).toHaveLength(1);
    expect((pending[0].payload as { kind?: string }).kind).toBe(
      'employment_conflict'
    );

    // Review P1 (real repo): re-applying the same conflicting extraction must
    // NOT queue a duplicate card. (The prior idempotency scan filtered on a
    // payload key that didn't exist, so this failed against the real repo while
    // the mock-echo unit test passed.)
    await backfill.backfill(
      bob,
      {
        experiences: [
          { company: 'Globex', start_date: '2021', end_date: '2021' },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.8 }
    );
    const pendingAfter = await new AISuggestionRepositoryFacade(
      createDatabaseWrapper(db)
    ).findWithOptions({ status: 'pending', suggestionType: 'relationship' });
    expect(pendingAfter).toHaveLength(1);

    // The existing Acme employment is untouched — asOf(2021) still Acme.
    const in2021 = await relationshipService.employerAsOf(bob, '2021-06-01');
    expect(in2021.data!.map((e) => e.company_name)).toEqual(['Acme']);
  });

  it('review follow-up: year/month-only backfill persists with the relation VALIDATOR ENABLED', async () => {
    // Regression for the HIGH review finding: the normalizer emits "2016" /
    // "2019-03", but RelationshipValidator.isValidDate requires full
    // YYYY-MM-DD. The prior suite disabled validation, masking that these
    // relations would never write in production. The validator is now ON
    // suite-wide (beforeEach); this test proves the boundary padding
    // (toStorableDate) lets year/month-only history persist under it.
    const dave = await seedContact('Dave');

    const result = await backfill.backfill(
      dave,
      {
        experiences: [
          {
            company: 'Acme',
            title: 'Engineer',
            start_date: '2016',
            end_date: '2019',
          },
          {
            company: 'Globex',
            title: 'Lead',
            start_date: '2019-03',
            end_date: '2022-11',
          },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.9 }
    );

    // With validation on, a "2020"-style date would have been rejected and
    // created would be 0. Padding makes both persist.
    expect(result.created).toBe(2);
    expect(result.conflicts).toBe(0);

    // Stored dates are full ISO, boundary-padded (start→first day, end→last).
    const rels = await relationshipService.queryRelations({
      from_entity_id: dave,
      relation_type: 'works_at',
    });
    const acme = (rels.data ?? []).find(
      (r) =>
        (r as { properties?: Record<string, unknown> }).properties
          ?.start_date === '2016-01-01'
    );
    expect(acme).toBeDefined();
    const acmeProps = (acme as { properties?: Record<string, unknown> })
      .properties!;
    expect(acmeProps.end_date).toBe('2019-12-31');
    const globex = (rels.data ?? []).find(
      (r) =>
        (r as { properties?: Record<string, unknown> }).properties
          ?.start_date === '2019-03-01'
    );
    expect(globex).toBeDefined();
    expect(
      (globex as { properties?: Record<string, unknown> }).properties!.end_date
    ).toBe('2022-11-30');

    // And asOf reads the padded history back across years.
    const in2017 = await relationshipService.employerAsOf(dave, '2017-06-01');
    expect(in2017.data!.map((e) => e.company_name)).toEqual(['Acme']);
    const in2021 = await relationshipService.employerAsOf(dave, '2021-06-01');
    expect(in2021.data!.map((e) => e.company_name)).toEqual(['Globex']);
  });

  it('AC5: re-applying the same extraction is idempotent', async () => {
    const carol = await seedContact('Carol');
    const profile = {
      experiences: [
        { company: 'Acme', start_date: '2016', end_date: '2019' },
        { company: 'Globex', start_date: '2019', end_date: '2022' },
      ],
    };
    const opts = { source: 'linkedin_enrichment', confidence: 0.9 };

    const first = await backfill.backfill(carol, profile, opts);
    expect(first.created).toBe(2);

    const second = await backfill.backfill(carol, profile, opts);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(2);

    // Exactly two works_at relations exist.
    const rels = await relationshipService.queryRelations({
      from_entity_id: carol,
      relation_type: 'works_at',
    });
    expect(rels.data).toHaveLength(2);
  });

  it('review #2: a stint ended via endRelation (rotation) is still deduped on re-apply (no duplicate)', async () => {
    const frank = await seedContact('Frank');
    const profile = {
      experiences: [{ company: 'Acme', start_date: '2016', end_date: '2019' }],
    };
    const opts = { source: 'linkedin_enrichment', confidence: 0.9 };

    const first = await backfill.backfill(frank, profile, opts);
    expect(first.created).toBe(1);

    // End the created works_at the COLUMN way — the LinkedIn job-change /
    // Apple-sync rotation path: flips is_current→0 + stamps valid_to, leaving
    // the properties JSON untouched. The DEFAULT queryRelations then hides it.
    const before = await relationshipService.queryRelations({
      from_entity_id: frank,
      relation_type: 'works_at',
    });
    expect(before.data).toHaveLength(1);
    const relId = (before.data![0] as { id: string }).id;
    await relationshipService.endRelation(relId, '2019-12-31');

    // The default (is_current=1) read no longer sees the rotated-away stint...
    const afterEnd = await relationshipService.queryRelations({
      from_entity_id: frank,
      relation_type: 'works_at',
    });
    expect(afterEnd.data).toHaveLength(0);

    // ...but re-applying the same profile must NOT create a duplicate: the dedup
    // read now includes ended stints (includeEnded), so it dedupes → created:0.
    const second = await backfill.backfill(frank, profile, opts);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);

    // Exactly ONE works_at row exists in total (the ended one), not a duplicate.
    const total = db
      .prepare(
        "SELECT COUNT(*) AS n FROM relations WHERE from_entity_id = ? AND relation_type = 'works_at'"
      )
      .get(frank) as { n: number };
    expect(total.n).toBe(1);
  });

  it('review #3 (reproduced): a stint ended via endRelation is NOT a false conflict for a later, non-overlapping job at a DIFFERENT company', async () => {
    const grace = await seedContact('Grace');
    const opts = { source: 'linkedin_enrichment', confidence: 0.9 };

    // Grace is CURRENTLY at Acme — a current works_at carries NO properties
    // end_date (the real tenure end will live only in the valid_to column).
    await backfill.backfill(
      grace,
      {
        experiences: [
          { company: 'Acme', start_date: '2015', is_current: true },
        ],
      },
      opts
    );

    // She leaves Acme the COLUMN way (LinkedIn job-change rotation / Apple sync):
    // endRelation stamps valid_to + flips is_current, leaving properties.end_date
    // NULL. The dedup matcher must read the valid_to column for the real end.
    const acmeRels = await relationshipService.queryRelations({
      from_entity_id: grace,
      relation_type: 'works_at',
    });
    expect(acmeRels.data).toHaveLength(1);
    await relationshipService.endRelation(
      (acmeRels.data![0] as { id: string }).id,
      '2019-12-31'
    );

    // Now backfill a genuinely-new, non-overlapping job at Globex (2020–2022).
    // BEFORE the fix: Acme read as open-ended (+infinity) because properties had
    // no end_date, so Globex 2020–2022 "overlapped" it → conflicts:1, created:0.
    // AFTER: Acme's effective end = valid_to (2019-12-31) → no overlap → created.
    const result = await backfill.backfill(
      grace,
      {
        experiences: [
          { company: 'Globex', start_date: '2020', end_date: '2022' },
        ],
      },
      opts
    );

    expect(result.created).toBe(1);
    expect(result.conflicts).toBe(0);
  });

  it('AC6: a current experience at a new employer rotates the existing current role (exactly one current remains)', async () => {
    const eve = await seedContact('Eve');
    const opts = { source: 'linkedin_enrichment', confidence: 0.9 };

    // Graph already has Eve currently at OldCo.
    await backfill.backfill(
      eve,
      {
        experiences: [
          { company: 'OldCo', start_date: '2015', is_current: true },
        ],
      },
      opts
    );

    // A new enrichment says Eve is now (currently) at NewCo.
    const result = await backfill.backfill(
      eve,
      {
        experiences: [
          { company: 'NewCo', start_date: '2022', is_current: true },
        ],
      },
      opts
    );
    expect(result.created).toBe(1);
    expect(result.skippedCurrent).toBe(0);

    const rels = await relationshipService.queryRelations({
      from_entity_id: eve,
      relation_type: 'works_at',
    });
    // Two works_at rows (OldCo + NewCo), but the canonical writer's
    // closePreviousEmployment left exactly ONE current after rotation.
    expect(rels.data).toHaveLength(2);
    const currents = (rels.data ?? []).filter(
      (r) =>
        (r as { properties?: Record<string, unknown> }).properties
          ?.is_current === true
    );
    expect(currents).toHaveLength(1);

    // Re-applying the same current role is a no-op skip (idempotent, no rotation).
    const again = await backfill.backfill(
      eve,
      {
        experiences: [
          { company: 'NewCo', start_date: '2022', is_current: true },
        ],
      },
      opts
    );
    expect(again.created).toBe(0);
    expect(again.skippedCurrent).toBe(1);
  });
});
