/**
 * Story 56.3 — CareerHistoryBackfillService orchestration.
 * Uses fake collaborators that simulate persistence (a mutable relations list
 * and a suggestions list) so dedup and idempotency are genuinely exercised.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CareerHistoryBackfillService,
  EMPLOYMENT_CONFLICT_KIND,
  type BackfillDeps,
  type BackfillProfile,
} from '../../../../../src/services/kg/intelligence/linkedin/CareerHistoryBackfillService';

interface RelationRow {
  id: string;
  to_entity_id: string;
  properties?: Record<string, unknown> | null;
}

function makeDeps(seedRelations: RelationRow[] = []) {
  const relations: RelationRow[] = [...seedRelations];
  const suggestions: Array<{ payload: Record<string, unknown> }> = [];
  const observations: Array<Record<string, unknown>> = [];
  const companyIds = new Map<string, string>();

  const findOrCreateCompany = vi.fn(async (name: string) => {
    if (!companyIds.has(name)) companyIds.set(name, `co-${name.toLowerCase()}`);
    return { id: companyIds.get(name)!, name };
  });

  const createWorksAtRelation = vi.fn(
    async (
      _contact: { id: string },
      company: { id: string },
      options: { startDate?: string; endDate?: string; isCurrent?: boolean }
    ) => {
      // Simulate persistence so a later run / experience dedupes against it.
      const id = `rel-${relations.length}`;
      relations.push({
        id,
        to_entity_id: company.id,
        properties: {
          start_date: options.startDate,
          end_date: options.endDate,
          is_current: options.isCurrent ?? false,
        },
      });
      return { id };
    }
  );

  const deps: BackfillDeps = {
    companyRelationManager: { findOrCreateCompany, createWorksAtRelation },
    relationshipService: {
      queryRelations: vi.fn(async () => ({ data: [...relations] })),
    },
    suggestionRepo: {
      create: vi.fn(async (input) => {
        suggestions.push({ payload: input.payload });
        return {};
      }),
      findWithOptions: vi.fn(async () =>
        suggestions.map((s) => ({ payload: s.payload }))
      ),
    },
    observationRepo: {
      create: vi.fn((o) => {
        observations.push(o);
      }),
    },
  };

  return {
    deps,
    relations,
    suggestions,
    observations,
    findOrCreateCompany,
    createWorksAtRelation,
  };
}

const OPTS = { source: 'linkedin_enrichment', confidence: 0.9 };

let ctx: ReturnType<typeof makeDeps>;
let svc: CareerHistoryBackfillService;

beforeEach(() => {
  ctx = makeDeps();
  svc = new CareerHistoryBackfillService(ctx.deps);
});

describe('CareerHistoryBackfillService.backfill', () => {
  it('AC1: creates ended historical relations for each new past position; skips the current one', async () => {
    const profile: BackfillProfile = {
      experiences: [
        {
          company: 'Acme',
          title: 'Engineer',
          start_date: '2018',
          end_date: '2020',
          is_current: false,
        },
        {
          company: 'Globex',
          title: 'Lead',
          start_date: '2020',
          end_date: '2022',
          is_current: false,
        },
        {
          company: 'Initech',
          title: 'Staff',
          start_date: '2022',
          is_current: true,
        },
      ],
    };

    const res = await svc.backfill('jane', profile, OPTS);

    expect(res.created).toBe(2);
    expect(res.skippedCurrent).toBe(1);
    expect(ctx.createWorksAtRelation).toHaveBeenCalledTimes(2);
    // AC6: the current role is never created as a second current works_at.
    expect(
      ctx.createWorksAtRelation.mock.calls.every(
        (c) => c[2].isCurrent === false
      )
    ).toBe(true);
    // AC3: provenance observation per created relation.
    expect(ctx.observations).toHaveLength(2);
    expect(ctx.observations[0].source).toBe('linkedin_enrichment');
  });

  it('AC2: dedupes a position matching an existing relation (same company + overlap)', async () => {
    ctx = makeDeps([
      {
        id: 'existing-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2018', end_date: '2020', is_current: false },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
      },
      OPTS
    );

    expect(res.skipped).toBe(1);
    expect(res.created).toBe(0);
    expect(ctx.createWorksAtRelation).not.toHaveBeenCalled();
  });

  it('AC4: a different-company overlap becomes a conflict card, not an overwrite', async () => {
    ctx = makeDeps([
      {
        id: 'existing-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2020', end_date: '2022', is_current: false },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Globex', start_date: '2021', end_date: '2021' },
        ],
      },
      OPTS
    );

    expect(res.conflicts).toBe(1);
    expect(res.created).toBe(0);
    expect(ctx.suggestions).toHaveLength(1);
    expect(ctx.suggestions[0].payload.kind).toBe(EMPLOYMENT_CONFLICT_KIND);
    expect(ctx.suggestions[0].payload.existing_company_id).toBe('co-acme');
    // Never touched the existing relation.
    expect(ctx.createWorksAtRelation).not.toHaveBeenCalled();
  });

  it('AC5: applying the same extraction twice is idempotent (no new relations)', async () => {
    const profile: BackfillProfile = {
      experiences: [
        { company: 'Acme', start_date: '2018', end_date: '2020' },
        { company: 'Globex', start_date: '2020', end_date: '2022' },
      ],
    };

    const first = await svc.backfill('jane', profile, OPTS);
    expect(first.created).toBe(2);

    const second = await svc.backfill('jane', profile, OPTS);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(2);
    // Still exactly 2 relations, 2 observations — no duplication on re-apply.
    expect(ctx.relations).toHaveLength(2);
    expect(ctx.observations).toHaveLength(2);
  });

  it('AC5: re-applying a conflicting extraction does not re-queue the card', async () => {
    ctx = makeDeps([
      {
        id: 'existing-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2020', end_date: '2022' },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);
    const profile: BackfillProfile = {
      experiences: [
        { company: 'Globex', start_date: '2021', end_date: '2021' },
      ],
    };

    await svc.backfill('jane', profile, OPTS);
    await svc.backfill('jane', profile, OPTS);

    expect(ctx.suggestions).toHaveLength(1); // not 2
  });

  it('AC7: a dateless experience still creates a relation (null start/end)', async () => {
    const res = await svc.backfill(
      'jane',
      {
        experiences: [{ company: 'Acme', title: 'Advisor' }],
      },
      OPTS
    );

    expect(res.created).toBe(1);
    const call = ctx.createWorksAtRelation.mock.calls[0][2];
    // Review D2: dateless → explicit null start (the writer stores NULL), not
    // undefined (which the shared writer would default to now()).
    expect(call.startDate).toBeNull();
    expect(call.endDate).toBeUndefined();
  });

  it('AC7: an experience with a missing/blank company is skipped, not fatal', async () => {
    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: '', title: 'Ghost' },
          { company: 'Acme', start_date: '2019', end_date: '2020' },
        ],
      },
      OPTS
    );

    expect(res.skippedNoCompany).toBe(1);
    expect(res.created).toBe(1);
  });

  it('runs the whole backfill in a single transaction when a manager is present', async () => {
    const withTransaction = vi.fn(<T>(fn: () => Promise<T>) => fn());
    const deps = { ...ctx.deps, transactionManager: { withTransaction } };
    const s = new CareerHistoryBackfillService(deps as BackfillDeps);

    await s.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2019' },
          { company: 'Globex', start_date: '2019', end_date: '2020' },
        ],
      },
      OPTS
    );

    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(ctx.createWorksAtRelation).toHaveBeenCalledTimes(2);
  });
});
