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
  // COLUMN fields carried by the `SELECT *` queryRelations result. A stint
  // rotated away by endRelation has is_current=false + valid_to stamped while
  // its properties JSON keeps a STALE is_current / no end_date.
  is_current?: boolean;
  valid_to?: Date | string | null;
}

function makeDeps(seedRelations: RelationRow[] = []) {
  const relations: RelationRow[] = [...seedRelations];
  const suggestions: Array<{
    payload: Record<string, unknown>;
    status: string;
  }> = [];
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
      options: {
        startDate?: string | null;
        endDate?: string;
        isCurrent?: boolean;
      }
    ) => {
      // Simulate closePreviousEmployment: creating a NEW current role ends any
      // prior current works_at (rotation), so exactly one current can remain.
      if (options.isCurrent) {
        for (const r of relations) {
          if (r.properties) r.properties.is_current = false;
        }
      }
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
        suggestions.push({ payload: input.payload, status: 'pending' });
        return {};
      }),
      findWithOptions: vi.fn(
        async (opts: { status?: string[]; entityId?: string }) =>
          suggestions
            .filter((s) => !opts?.status || opts.status.includes(s.status))
            .filter(
              (s) =>
                !opts?.entityId ||
                s.payload.entity_id === opts.entityId ||
                s.payload.contact_id === opts.entityId
            )
            .map((s) => ({ payload: s.payload }))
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
  it('AC1 + AC6: creates ended historical relations for each past position and reconciles the current one via rotation', async () => {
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

    // Two ended positions + the current role reconciled (no existing current
    // employer in the graph → the current role is CREATED, not skipped).
    expect(res.created).toBe(3);
    expect(res.skippedCurrent).toBe(0);
    expect(ctx.createWorksAtRelation).toHaveBeenCalledTimes(3);
    // AC6: exactly one current works_at exists after the run.
    const currentCalls = ctx.createWorksAtRelation.mock.calls.filter(
      (c) => c[2].isCurrent === true
    );
    expect(currentCalls).toHaveLength(1);
    expect(
      ctx.relations.filter((r) => r.properties?.is_current === true)
    ).toHaveLength(1);
    // AC3: provenance observation per created relation.
    expect(ctx.observations).toHaveLength(3);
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

  it('wraps the run in an injected transactionManager when one is provided (optional wiring, not the production path)', async () => {
    // NOTE: production (IntelligenceServiceFacade) wires NO transactionManager —
    // persistence is per-write + idempotent-retry-safe. This asserts only that
    // an injected manager, when present, wraps the run once; it is not evidence
    // of production single-transaction atomicity.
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

  it('AC5 round-trip: re-applying a single-year stint dedupes against the padded stored dates (created:1 the second run)', async () => {
    // Regression (review): the first run persists "2019" as full-ISO
    // "2019-01-01".."2019-12-31" (validator padding). On re-apply the candidate
    // normalizes back to year "2019"; without granularity-consistent comparison
    // the zero-width year neither overlaps nor equals the stored month-collapsed
    // form and the stint is duplicated.
    const profile: BackfillProfile = {
      experiences: [{ company: 'Acme', start_date: '2019', end_date: '2019' }],
    };

    const first = await svc.backfill('jane', profile, OPTS);
    expect(first.created).toBe(1);

    const second = await svc.backfill('jane', profile, OPTS);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);
    // Exactly one relation persisted across both runs.
    expect(ctx.relations).toHaveLength(1);
  });

  it('AC6: a current role at a different company rotates the existing current employer (exactly one current remains)', async () => {
    ctx = makeDeps([
      {
        id: 'existing-oldco',
        to_entity_id: 'co-oldco',
        properties: { start_date: '2015-01-01', is_current: true },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          {
            company: 'Newco',
            title: 'CTO',
            start_date: '2022',
            is_current: true,
          },
        ],
      },
      OPTS
    );

    expect(res.created).toBe(1);
    expect(res.skippedCurrent).toBe(0);
    // Exactly one current works_at after rotation, and it is the new employer.
    const currents = ctx.relations.filter(
      (r) => r.properties?.is_current === true
    );
    expect(currents).toHaveLength(1);
    expect(currents[0].to_entity_id).toBe('co-newco');
  });

  it('AC6: a current role that already matches the graph current employer is a no-op skip (idempotent)', async () => {
    ctx = makeDeps([
      {
        id: 'existing-newco',
        to_entity_id: 'co-newco',
        properties: { start_date: '2022-01-01', is_current: true },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          {
            company: 'Newco',
            title: 'CTO',
            start_date: '2022',
            is_current: true,
          },
        ],
      },
      OPTS
    );

    expect(res.skippedCurrent).toBe(1);
    expect(res.created).toBe(0);
    expect(ctx.createWorksAtRelation).not.toHaveBeenCalled();
    expect(ctx.observations).toHaveLength(0);
  });

  it('review: a failed (null) writer result is not a silent success — no provenance, created not incremented', async () => {
    ctx.createWorksAtRelation.mockResolvedValueOnce(null);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
      },
      OPTS
    );

    expect(res.created).toBe(0);
    // No provenance observation and no phantom dedup entry for a write that
    // never persisted.
    expect(ctx.observations).toHaveLength(0);
    expect(ctx.relations).toHaveLength(0);
  });

  it('review P1: the conflict payload carries entity_id for the per-contact idempotency scan', async () => {
    ctx = makeDeps([
      {
        id: 'existing-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2020', end_date: '2022' },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Globex', start_date: '2021', end_date: '2021' },
        ],
      },
      OPTS
    );

    expect(ctx.suggestions).toHaveLength(1);
    expect(ctx.suggestions[0].payload.entity_id).toBe('jane');
    // contact_id kept for existing readers.
    expect(ctx.suggestions[0].payload.contact_id).toBe('jane');
  });

  it('AC3: every created relation carries the run provenance (source + confidence) into the canonical writer', async () => {
    // The service must pass options.source / options.confidence through to
    // createWorksAtRelation (CareerHistoryBackfillService.applyEndedExperience)
    // — dropping either silently strips relation-level provenance. Production
    // wires these from the renderer (useLinkedInEnrich): source
    // 'linkedin_enrichment', confidence LLM_EXTRACTION_CONFIDENCE (0.75); the
    // load-bearing pin here is the pass-through of whatever options carry.
    await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
      },
      OPTS
    );

    expect(ctx.createWorksAtRelation).toHaveBeenCalledTimes(1);
    expect(ctx.createWorksAtRelation.mock.calls[0][2]).toMatchObject({
      source: 'linkedin_enrichment',
      confidence: 0.9,
    });
  });

  it('AC7: a start-only (no end, not current) experience becomes an open-ended NON-current relation with a padded start', async () => {
    // { start_date: '2019' } with no end_date and no is_current flag routes
    // through applyEndedExperience: start pads to the period's first day
    // ('2019-01-01'), end stays undefined (open-ended), and isCurrent is
    // explicitly false — the stint is historical/unknown-end, never promoted
    // to the contact's current employer.
    const res = await svc.backfill(
      'jane',
      { experiences: [{ company: 'Acme', title: 'Engineer', start_date: '2019' }] },
      OPTS
    );

    expect(res.created).toBe(1);
    const call = ctx.createWorksAtRelation.mock.calls[0][2];
    expect(call.startDate).toBe('2019-01-01');
    expect(call.endDate).toBeUndefined();
    expect(call.isCurrent).toBe(false);
  });

  it('review: a DEFERRED conflict is not re-queued on the next run (still waiting, not forgotten)', async () => {
    // Mirror of the rejected-card test below: 'deferred' is in the idempotency
    // scan's status list, so a card the user postponed must not be duplicated
    // by the next enrichment run.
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
    expect(ctx.suggestions).toHaveLength(1);

    // The user defers the conflict card.
    ctx.suggestions[0].status = 'deferred';

    // A later enrichment run must NOT queue a second card for the same
    // contact + company + period.
    await svc.backfill('jane', profile, OPTS);
    expect(ctx.suggestions).toHaveLength(1);
  });

  it('review: a REJECTED conflict is not re-queued on the next run (decided-once)', async () => {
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
    expect(ctx.suggestions).toHaveLength(1);

    // The user rejects the conflict card.
    ctx.suggestions[0].status = 'rejected';

    // A later enrichment run must NOT re-create the declined conflict.
    await svc.backfill('jane', profile, OPTS);
    expect(ctx.suggestions).toHaveLength(1);
  });

  it('review #2: the dedup read requests ended stints too (includeEnded) so a rotated-away stint is not duplicated', async () => {
    await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2018', end_date: '2020' },
        ],
      },
      OPTS
    );

    // loadExistingEmployment must query with includeEnded so a works_at ended
    // via endRelation (is_current column 0) still feeds dedup.
    expect(ctx.deps.relationshipService.queryRelations).toHaveBeenCalledWith(
      expect.objectContaining({
        from_entity_id: 'jane',
        relation_type: 'works_at',
        includeEnded: true,
      })
    );
  });

  it('review #3 (reproduced): a stint ended via endRelation (valid_to column, no JSON end_date) is NOT a false conflict for a later, non-overlapping DIFFERENT-company job', async () => {
    // Existing Acme rotated away by endRelation: is_current COLUMN 0 + valid_to
    // stamped, properties has NO end_date and a STALE is_current: true.
    ctx = makeDeps([
      {
        id: 'ended-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2015-01-01', is_current: true },
        is_current: false,
        valid_to: '2019-12-31',
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Globex', start_date: '2020', end_date: '2022' },
        ],
      },
      OPTS
    );

    // Effective end = valid_to (2019) → Globex 2020–2022 does NOT overlap → new.
    // Pre-fix Acme read open-ended (+inf) → conflict:1, created:0.
    expect(res.created).toBe(1);
    expect(res.conflicts).toBe(0);
    expect(ctx.suggestions).toHaveLength(0);
  });

  it('review #3: a SAME-company rejoin after a real (column) end is classified NEW, not dedup-skipped (no silent data loss)', async () => {
    // Same ended Acme (valid_to 2019, no JSON end_date). A later, non-overlapping
    // rejoin at the SAME company must NOT be swallowed as `identical`. Pre-fix
    // the open-ended read made it overlap → skipped (silent data loss).
    ctx = makeDeps([
      {
        id: 'ended-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2015-01-01', is_current: true },
        is_current: false,
        valid_to: '2019-12-31',
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    const res = await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Acme', start_date: '2021', end_date: '2023' },
        ],
      },
      OPTS
    );

    expect(res.skipped).toBe(0);
    expect(res.created).toBe(1);
  });

  it('review #3: the conflict payload carries the extraction confidence for the accept path', async () => {
    ctx = makeDeps([
      {
        id: 'existing-acme',
        to_entity_id: 'co-acme',
        properties: { start_date: '2020', end_date: '2022' },
      },
    ]);
    svc = new CareerHistoryBackfillService(ctx.deps);

    await svc.backfill(
      'jane',
      {
        experiences: [
          { company: 'Globex', start_date: '2021', end_date: '2021' },
        ],
      },
      { source: 'linkedin_enrichment', confidence: 0.77 }
    );

    expect(ctx.suggestions).toHaveLength(1);
    // Without this, applyEmploymentConflict reads payload.confidence as undefined
    // and the accepted works_at loses the extraction's confidence.
    expect(ctx.suggestions[0].payload.confidence).toBe(0.77);
  });
});
