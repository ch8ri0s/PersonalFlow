/**
 * HistoricalDedupSweep Unit Tests (Story 52.7, Phase B)
 *
 * Verifies the sweep's decision logic in isolation (all deps are fakes/
 * mocks — no real database): keepSeparate pairs are skipped, the safe auto
 * band (disjoint sources) auto-merges with the fills-only `properties`
 * strategy, a same-source auto-band pair is
 * queued for review instead of merged (AC3), review-band pairs are queued,
 * re-runs are idempotent (guarded by `findPendingGroupByEntityIds`), and
 * the blocking-key backfill step runs before the sweep proper.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fc from 'fast-check';
import { HistoricalDedupSweep } from '../../../../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import type { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import type { BlockingKeyService } from '../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { DuplicateGroupRepository } from '../../../../../../src/repositories/DuplicateGroupRepository';
import type { EntityMergeService } from '../../../../../../src/services/kg/workflows/EntityMergeService';
import type { ContactSourceRecordRepository } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import type { SourceConnector } from '../../../../../../src/types/merge-source';

interface FakeRow {
  id: string;
  properties: string;
  embedding: null;
}

/**
 * Minimal in-memory stand-in for the two SQL shapes `HistoricalDedupSweep`
 * issues: the blocking-key backfill scan (`NOT EXISTS` against a
 * `backfilled` set this fake tracks) and the main id-ordered contact scan.
 * `get()` resolves a single contact by id (used for the candidate side of a
 * pair), returning `undefined` once "soft-deleted" (removed from `rows`) —
 * mirrors `is_current = 1` filtering without a real database.
 */
function fakeDb(initialRows: FakeRow[]): {
  db: IDatabaseAccess;
  backfilled: Set<string>;
  softDelete: (id: string) => void;
} {
  const rows = [...initialRows];
  const backfilled = new Set<string>();

  const sortedAfter = (afterId: string) =>
    rows.filter((r) => r.id > afterId).sort((a, b) => a.id.localeCompare(b.id));

  const db = {
    all: vi.fn(async (sql: string, params: unknown[] = []) => {
      const [afterId, limit] = params as [string, number];
      const candidates = sql.includes('NOT EXISTS')
        ? sortedAfter(afterId).filter((r) => !backfilled.has(r.id))
        : sortedAfter(afterId);
      return candidates.slice(0, limit);
    }),
    get: vi.fn(async (_sql: string, params: unknown[] = []) => {
      const [id] = params as [string];
      return rows.find((r) => r.id === id);
    }),
  } as unknown as IDatabaseAccess;

  return {
    db,
    backfilled,
    softDelete: (id: string) => {
      const idx = rows.findIndex((r) => r.id === id);
      if (idx >= 0) rows.splice(idx, 1);
    },
  };
}

function contact(id: string, fields: Record<string, unknown> = {}): FakeRow {
  return { id, properties: JSON.stringify(fields), embedding: null };
}

describe('HistoricalDedupSweep', () => {
  let matcher: { scorePair: ReturnType<typeof vi.fn> };
  let blockingKeyService: {
    upsertForEntity: ReturnType<typeof vi.fn>;
    getCandidates: ReturnType<typeof vi.fn>;
  };
  let duplicateGroupRepo: {
    findPendingGroupByEntityIds: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    addMember: ReturnType<typeof vi.fn>;
  };
  let entityMergeService: { mergeEntities: ReturnType<typeof vi.fn> };

  const baseScore = {
    overall: 0.97,
    isDuplicate: true,
    fieldScores: { email: 1 },
    fieldBreakdown: [],
  };

  beforeEach(() => {
    matcher = { scorePair: vi.fn() };
    blockingKeyService = {
      upsertForEntity: vi.fn(),
      getCandidates: vi.fn((entityId: string) =>
        entityId === 'a1' ? ['a2'] : entityId === 'a2' ? ['a1'] : []
      ),
    };
    duplicateGroupRepo = {
      findPendingGroupByEntityIds: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'group-1' }),
      addMember: vi.fn().mockResolvedValue({ id: 'member-1' }),
    };
    entityMergeService = {
      mergeEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { merged_entity: { id: 'a1' }, merged_count: 1 },
      }),
    };
  });

  function buildSweep(
    db: IDatabaseAccess,
    sourceRecordRepo?: ContactSourceRecordRepository
  ): HistoricalDedupSweep {
    return new HistoricalDedupSweep({
      db,
      matcher: matcher as unknown as UnifiedDedupMatcher,
      blockingKeyService: blockingKeyService as unknown as BlockingKeyService,
      duplicateGroupRepo:
        duplicateGroupRepo as unknown as DuplicateGroupRepository,
      entityMergeService: entityMergeService as unknown as EntityMergeService,
      sourceRecordRepo,
    });
  }

  function fakeSourceRepo(
    byEntity: Record<string, Array<{ connector: string; observedAt: number }>>
  ): ContactSourceRecordRepository {
    return {
      getByEntity: (entityId: string) => byEntity[entityId] ?? [],
    } as unknown as ContactSourceRecordRepository;
  }

  it('skips a pair the matcher marks keepSeparate', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: true,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
    expect(result.skippedKeepSeparate).toBe(1);
    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(0);
  });

  it('auto-merges a safe (disjoint-source) auto-band pair', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).toHaveBeenCalledWith({
      primary_entity_id: 'a1',
      duplicate_entity_ids: ['a2'],
      merge_strategy: 'properties',
    });
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
    expect(result.autoMerged).toBe(1);
    expect(result.queued).toBe(0);
  });

  it('AC3: an auto-band SAME-SOURCE pair is queued for review, never auto-merged', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: true,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(duplicateGroupRepo.addMember).toHaveBeenCalledWith(
      'group-1',
      'a1',
      baseScore.fieldScores,
      true
    );
    expect(duplicateGroupRepo.addMember).toHaveBeenCalledWith(
      'group-1',
      'a2',
      baseScore.fieldScores,
      false
    );
    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(1);
  });

  it('does not pass a most-recent connector as aSource/bSource (set intersection must run)', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    const sourceRecordRepo = fakeSourceRepo({
      a1: [
        { connector: 'apple', observedAt: 1 },
        { connector: 'linkedin', observedAt: 99 },
      ],
      a2: [{ connector: 'apple', observedAt: 50 }],
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    await buildSweep(db, sourceRecordRepo).run({ batchSize: 10 });

    expect(matcher.scorePair).toHaveBeenCalled();
    for (const [, , ids] of matcher.scorePair.mock.calls) {
      expect(ids).toEqual({ aId: expect.any(String), bId: expect.any(String) });
      expect(ids).not.toHaveProperty('aSource');
      expect(ids).not.toHaveProperty('bSource');
    }
  });

  it('AC3: shared connector + newer other source is queued, never auto-merged', async () => {
    const { db } = fakeDb([
      contact('a1', { first_name: 'Alex', last_name: 'Kim', company: 'Acme' }),
      contact('a2', { first_name: 'Alex', last_name: 'Kim', company: 'Acme' }),
    ]);
    // Most-recent connectors differ (linkedin vs apple) but both still have
    // an apple row — the production wiring used to treat that as disjoint.
    const sourceRecordRepo = fakeSourceRepo({
      a1: [
        { connector: 'apple', observedAt: 1 },
        { connector: 'linkedin', observedAt: 99 },
      ],
      a2: [{ connector: 'apple', observedAt: 50 }],
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db, sourceRecordRepo).run({
      batchSize: 10,
    });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(1);
  });

  it('source-aware: missing source records on one side queues instead of auto-merging', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    const sourceRecordRepo = fakeSourceRepo({
      a1: [{ connector: 'linkedin', observedAt: 10 }],
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db, sourceRecordRepo).run({
      batchSize: 10,
    });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(1);
  });

  it('still auto-merges when source records exist and connectors are disjoint', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    const sourceRecordRepo = fakeSourceRepo({
      a1: [{ connector: 'linkedin', observedAt: 10 }],
      a2: [{ connector: 'apple', observedAt: 10 }],
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db, sourceRecordRepo).run({
      batchSize: 10,
    });

    expect(entityMergeService.mergeEntities).toHaveBeenCalledWith({
      primary_entity_id: 'a1',
      duplicate_entity_ids: ['a2'],
      merge_strategy: 'properties',
    });
    expect(result.autoMerged).toBe(1);
    expect(result.queued).toBe(0);
  });

  it('property: any shared connector blocks auto-merge regardless of recency', async () => {
    const connectors: SourceConnector[] = [
      'apple',
      'linkedin',
      'gmail',
      'manual',
    ];
    await fc.assert(
      fc.asyncProperty(
        fc.subarray(connectors, { minLength: 1 }),
        fc.subarray(connectors, { minLength: 1 }),
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 1, max: 100 }),
        async (aConnectors, bConnectors, aLatest, bLatest) => {
          fc.pre(
            aConnectors.some((connector) => bConnectors.includes(connector))
          );

          const { db } = fakeDb([
            contact('a1', { email: 'a@example.com' }),
            contact('a2', { email: 'a@example.com' }),
          ]);
          const sourceRecordRepo = fakeSourceRepo({
            a1: aConnectors.map((connector, index) => ({
              connector,
              observedAt:
                index === aConnectors.length - 1 ? aLatest + 1000 : index,
            })),
            a2: bConnectors.map((connector, index) => ({
              connector,
              observedAt: index === bConnectors.length - 1 ? bLatest : index,
            })),
          });
          matcher.scorePair.mockReturnValue({
            ...baseScore,
            band: 'auto',
            sameSource: false,
            keepSeparate: false,
          });
          entityMergeService.mergeEntities.mockClear();

          const result = await buildSweep(db, sourceRecordRepo).run({
            batchSize: 10,
          });
          expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
          expect(result.autoMerged).toBe(0);
        }
      ),
      { numRuns: 20 }
    );
  });

  it('queues a review-band pair', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      overall: 0.75,
      band: 'review',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(result.queued).toBe(1);
  });

  it('does not queue when a pending group for the pair already exists (idempotent re-run)', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    duplicateGroupRepo.findPendingGroupByEntityIds.mockResolvedValue({
      id: 'existing-group',
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'review',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(duplicateGroupRepo.findPendingGroupByEntityIds).toHaveBeenCalledWith(
      ['a1', 'a2'],
      'Contact'
    );
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.addMember).not.toHaveBeenCalled();
    expect(result.queued).toBe(0);
  });

  it('backfills contact_blocking_keys for every contact lacking a row before sweeping', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com', first_name: 'A' }),
      contact('a2', { email: 'a@example.com', first_name: 'A' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });

    await buildSweep(db).run({ batchSize: 10 });

    expect(blockingKeyService.upsertForEntity).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({ email: 'a@example.com', first_name: 'A' })
    );
    expect(blockingKeyService.upsertForEntity).toHaveBeenCalledWith(
      'a2',
      expect.objectContaining({ email: 'a@example.com', first_name: 'A' })
    );
  });

  it('does not re-backfill a contact that already has a blocking-key row', async () => {
    const { db, backfilled } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    backfilled.add('a1');
    backfilled.add('a2');
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });

    await buildSweep(db).run({ batchSize: 10 });

    expect(blockingKeyService.upsertForEntity).not.toHaveBeenCalled();
  });

  it('skips a "no_match" pair entirely (neither merged nor queued)', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'different@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      overall: 0.1,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
    expect(result.queued).toBe(0);
    expect(result.autoMerged).toBe(0);
  });

  it('respects autoMerge: false by queueing instead of merging an auto-band disjoint pair', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({
      batchSize: 10,
      autoMerge: false,
    });

    expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(result.autoMerged).toBe(0);
    expect(result.queued).toBe(1);
  });

  it('falls back to queueing when the auto-merge attempt fails', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    entityMergeService.mergeEntities.mockResolvedValue({
      success: false,
      error: { code: 'MERGE_FAILED', message: 'boom' },
    });
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'auto',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(entityMergeService.mergeEntities).toHaveBeenCalledTimes(1);
    expect(result.autoMerged).toBe(0);
    expect(duplicateGroupRepo.create).toHaveBeenCalledTimes(1);
    expect(result.queued).toBe(1);
  });

  it('scans every contact and counts them regardless of pairing outcome', async () => {
    const { db } = fakeDb([
      contact('a1', { email: 'a@example.com' }),
      contact('a2', { email: 'a@example.com' }),
    ]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });

    const result = await buildSweep(db).run({ batchSize: 10 });

    expect(result.scanned).toBe(2);
  });

  describe('cancellation (PERF-02)', () => {
    const noMatch = {
      ...baseScore,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    };

    it('reports cancelled:false on an uninterrupted run', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      matcher.scorePair.mockReturnValue(noMatch);

      const result = await buildSweep(db).run({
        batchSize: 10,
        signal: new AbortController().signal,
      });

      expect(result.cancelled).toBe(false);
      expect(result.scanned).toBe(2);
    });

    it('returns before touching the database when already aborted', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      const controller = new AbortController();
      controller.abort();

      const result = await buildSweep(db).run({
        batchSize: 10,
        signal: controller.signal,
      });

      expect(result.cancelled).toBe(true);
      expect(result.scanned).toBe(0);
      expect(db.all).not.toHaveBeenCalled();
      expect(blockingKeyService.upsertForEntity).not.toHaveBeenCalled();
    });

    it('stops at the next batch boundary once aborted mid-run', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2'), contact('a3')]);
      const controller = new AbortController();
      matcher.scorePair.mockReturnValue(noMatch);
      // Abort while the first contact is being swept — the current batch
      // finishes (persisted work stays consistent) and the next is skipped.
      blockingKeyService.getCandidates.mockImplementation(() => {
        controller.abort();
        return [];
      });

      const result = await buildSweep(db).run({
        batchSize: 1,
        signal: controller.signal,
      });

      expect(result.cancelled).toBe(true);
      expect(result.scanned).toBe(1);
    });

    it('stops the blocking-key backfill once aborted', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2'), contact('a3')]);
      const controller = new AbortController();
      blockingKeyService.upsertForEntity.mockImplementation(() => {
        controller.abort();
      });

      const result = await buildSweep(db).run({
        batchSize: 1,
        signal: controller.signal,
      });

      expect(result.cancelled).toBe(true);
      expect(result.scanned).toBe(0);
      expect(blockingKeyService.upsertForEntity).toHaveBeenCalledTimes(1);
    });
  });
});
