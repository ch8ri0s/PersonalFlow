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
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import fc from 'fast-check';
import { HistoricalDedupSweep } from '../../../../../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';
import { logger } from '../../../../../../src/utils/logger';
import { BlockingKeyService as RealBlockingKeyService } from '../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import { BlockingKeyRepository } from '../../../../../../src/repositories/BlockingKeyRepository';
import { up as upContactBlockingKeys } from '../../../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { KG_SCHEMA } from '../../../../../setup/testSchema';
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
 * issues: the blocking-key backfill scan (the only query that reads
 * `contact_blocking_keys`; modelled as "no complete row yet" against a
 * `backfilled` set this fake tracks) and the main id-ordered contact scan.
 * The backfill's null-key repair predicate needs real SQLite — see the
 * "blocking-key repair (real SQLite)" block at the bottom of this file.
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
      const candidates = sql.includes('contact_blocking_keys')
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
    recomputeForEntity: ReturnType<typeof vi.fn>;
    recomputeForEntities: ReturnType<typeof vi.fn>;
    removeForEntity: ReturnType<typeof vi.fn>;
    getCandidates: ReturnType<typeof vi.fn>;
    loadStoredFields: ReturnType<typeof vi.fn>;
    loadStoredFieldsBatch: ReturnType<typeof vi.fn>;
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
      recomputeForEntity: vi.fn().mockReturnValue(true),
      recomputeForEntities: vi.fn((ids: string[]) => ({
        rekeyed: ids,
        removed: [],
      })),
      removeForEntity: vi.fn(),
      getCandidates: vi.fn((entityId: string) =>
        entityId === 'a1' ? ['a2'] : entityId === 'a2' ? ['a1'] : []
      ),
      // No stored state beyond the properties unless a test says so: the
      // sweep then falls back to the row's properties.
      loadStoredFields: vi.fn().mockReturnValue(null),
      loadStoredFieldsBatch: vi.fn(() => new Map()),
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
    sourceRecordRepo?: Pick<ContactSourceRecordRepository, 'getLiveByEntity'>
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
    byEntity: Record<
      string,
      Array<{ connector: SourceConnector; observedAt: number }>
    >
  ): Pick<ContactSourceRecordRepository, 'getLiveByEntity'> {
    return {
      getLiveByEntity: (entityId: string) =>
        (byEntity[entityId] ?? []).map(({ connector, observedAt }) => ({
          id: `src-${entityId}-${connector}`,
          entityId,
          connector,
          source: connector,
          remoteId: null,
          payload: null,
          provenance: null,
          observedAt,
          createdAt: observedAt,
          updatedAt: observedAt,
        })),
    };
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

    // DW-282: rekeyed from stored state, never a properties-only rewrite.
    // DW-345: one batch per backfill page.
    expect(blockingKeyService.recomputeForEntities.mock.calls).toEqual([
      [['a1', 'a2']],
    ]);
    expect(blockingKeyService.recomputeForEntity).not.toHaveBeenCalled();
    expect(blockingKeyService.upsertForEntity).not.toHaveBeenCalled();
  });

  it('DW-345: retries a backfill page per contact when the batch throws, skipping only the failing one', async () => {
    const { db } = fakeDb([contact('a1'), contact('a2'), contact('a3')]);
    matcher.scorePair.mockReturnValue({
      ...baseScore,
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });
    blockingKeyService.recomputeForEntities.mockImplementation(() => {
      throw new Error('batch write failed');
    });
    blockingKeyService.recomputeForEntity.mockImplementation((id: string) => {
      if (id === 'a2') throw new Error('bad row');
      // a3 is no longer a current contact: the fallback removes its keys.
      return id !== 'a3';
    });
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});

    try {
      const result = await buildSweep(db).run({ batchSize: 10 });

      expect(result.cancelled).toBe(false);
      expect(result.scanned).toBe(3);
      expect(blockingKeyService.recomputeForEntity.mock.calls).toEqual([
        ['a1'],
        ['a2'],
        ['a3'],
      ]);
      expect(blockingKeyService.removeForEntity.mock.calls).toEqual([['a3']]);
      expect(warn).toHaveBeenCalledWith(
        'HistoricalDedupSweep backfill: batched blocking-key re-key failed; retrying per contact',
        { contacts: 3, error: 'batch write failed' }
      );
      expect(warn).toHaveBeenCalledWith(
        'HistoricalDedupSweep backfill: blocking-key re-key failed',
        { entityId: 'a2', error: 'bad row' }
      );
      expect(error).toHaveBeenCalledWith(
        'HistoricalDedupSweep: blocking-key backfill failed',
        { failedIds: ['a2'] }
      );
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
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

    expect(blockingKeyService.recomputeForEntities).not.toHaveBeenCalled();
    expect(blockingKeyService.recomputeForEntity).not.toHaveBeenCalled();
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
      expect(blockingKeyService.recomputeForEntities).not.toHaveBeenCalled();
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
      blockingKeyService.recomputeForEntities.mockImplementation(
        (ids: string[]) => {
          controller.abort();
          return { rekeyed: ids, removed: [] };
        }
      );

      const result = await buildSweep(db).run({
        batchSize: 1,
        signal: controller.signal,
      });

      expect(result.cancelled).toBe(true);
      expect(result.scanned).toBe(0);
      expect(blockingKeyService.recomputeForEntities).toHaveBeenCalledTimes(1);
    });
  });

  describe('full sweep on stored state (DW-300)', () => {
    const reviewScore = {
      ...baseScore,
      overall: 0.75,
      band: 'review',
      sameSource: false,
      keepSeparate: false,
    };

    it('blocks and scores on the stored state, not the bare properties', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      blockingKeyService.loadStoredFieldsBatch.mockImplementation(
        (ids: string[]) =>
          new Map(
            ids.map((id) => [
              id,
              { email: 'entity@example.com', first_name: id },
            ])
          )
      );
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({ batchSize: 10 });

      expect(result.queued).toBe(1);
      expect(blockingKeyService.getCandidates).toHaveBeenCalledWith(
        'a1',
        expect.objectContaining({ email: 'entity@example.com' })
      );
      const [aRecord, bRecord] = matcher.scorePair.mock.calls[0];
      expect(aRecord).toMatchObject({ email: 'entity@example.com' });
      expect(bRecord).toMatchObject({ email: 'entity@example.com' });
    });

    it('reads stored state in batches: once per page, once per contact for uncached candidates, never per pair', async () => {
      const { db } = fakeDb([
        contact('a1'),
        contact('a2'),
        contact('a3'),
        contact('z1'),
      ]);
      blockingKeyService.getCandidates.mockImplementation((id: string) =>
        id === 'a1' ? ['a2', 'a3', 'z1'] : []
      );
      blockingKeyService.loadStoredFieldsBatch.mockImplementation(
        (ids: string[]) => new Map(ids.map((id) => [id, { first_name: id }]))
      );
      matcher.scorePair.mockReturnValue(reviewScore);

      await buildSweep(db).run({ batchSize: 3 });

      expect(blockingKeyService.loadStoredFieldsBatch.mock.calls).toEqual([
        [['a1', 'a2', 'a3']], // page 1
        [['z1']], // a1's candidate outside the page
        [['z1']], // page 2 (the page cache is reset per page)
      ]);
      expect(blockingKeyService.loadStoredFields).not.toHaveBeenCalled();
      expect(matcher.scorePair).toHaveBeenCalledTimes(3);
    });

    it("re-reads an auto-merge survivor's stored state for its next pair", async () => {
      const { db, softDelete } = fakeDb([
        contact('a1'),
        contact('a2'),
        contact('a3'),
      ]);
      blockingKeyService.getCandidates.mockImplementation((id: string) =>
        id === 'a1' ? ['a2', 'a3'] : []
      );
      blockingKeyService.loadStoredFieldsBatch.mockImplementation(
        (ids: string[]) =>
          new Map(ids.map((id) => [id, { email: `${id}@example.com` }]))
      );
      blockingKeyService.loadStoredFields.mockImplementation((id: string) =>
        id === 'a1' ? { email: 'merged@example.com' } : null
      );
      entityMergeService.mergeEntities.mockImplementation(async () => {
        softDelete('a2');
        return { success: true };
      });
      matcher.scorePair
        .mockReturnValueOnce({
          ...baseScore,
          band: 'auto',
          sameSource: false,
          keepSeparate: false,
        })
        .mockReturnValue(reviewScore);

      await buildSweep(db).run({ batchSize: 10 });

      expect(blockingKeyService.loadStoredFields).toHaveBeenCalledWith('a1');
      const [aRecord] = matcher.scorePair.mock.calls[1];
      expect(aRecord).toMatchObject({ email: 'merged@example.com' });
    });
  });

  describe('targeted mode (DW-282)', () => {
    const reviewScore = {
      ...baseScore,
      overall: 0.75,
      band: 'review',
      sameSource: false,
      keepSeparate: false,
    };
    let targeted: {
      recomputeForEntity: ReturnType<typeof vi.fn>;
      loadStoredFields: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      targeted = {
        recomputeForEntity: vi.fn().mockReturnValue(true),
        loadStoredFields: vi.fn((id: string) => ({
          email: 'shared@example.com',
          first_name: id,
        })),
      };
      Object.assign(blockingKeyService, targeted);
    });

    it('finds a pair with a LOWER-id older contact (no id-order rule)', async () => {
      const { db } = fakeDb([contact('a1'), contact('b9')]);
      blockingKeyService.getCandidates.mockImplementation((id: string) =>
        id === 'b9' ? ['a1'] : []
      );
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({
        entityIds: ['b9'],
        autoMerge: false,
      });

      expect(result.queued).toBe(1);
      expect(
        duplicateGroupRepo.findPendingGroupByEntityIds
      ).toHaveBeenCalledWith(['b9', 'a1'], 'Contact');
    });

    it('finds a pair with a HIGHER-id older contact', async () => {
      const { db } = fakeDb([contact('a1'), contact('z9')]);
      blockingKeyService.getCandidates.mockImplementation((id: string) =>
        id === 'a1' ? ['z9'] : []
      );
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({ entityIds: ['a1'] });

      expect(result.queued).toBe(1);
    });

    it('recomputes the contact keys first and skips the backfill phase', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      matcher.scorePair.mockReturnValue(reviewScore);

      await buildSweep(db).run({ entityIds: ['a1'] });

      expect(targeted.recomputeForEntity).toHaveBeenCalledWith('a1');
      expect(blockingKeyService.upsertForEntity).not.toHaveBeenCalled();
      expect(
        (db.all as ReturnType<typeof vi.fn>).mock.calls.some(([sql]) =>
          String(sql).includes('contact_blocking_keys')
        )
      ).toBe(false);
    });

    it('blocks and scores on the stored state, not the bare properties', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      matcher.scorePair.mockReturnValue(reviewScore);

      await buildSweep(db).run({ entityIds: ['a1'] });

      expect(blockingKeyService.getCandidates).toHaveBeenCalledWith(
        'a1',
        expect.objectContaining({ email: 'shared@example.com' })
      );
      const [aRecord, bRecord] = matcher.scorePair.mock.calls[0];
      expect(aRecord).toMatchObject({ email: 'shared@example.com' });
      expect(bRecord).toMatchObject({ email: 'shared@example.com' });
    });

    it('a high-confidence pair is only queued when autoMerge is false', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      matcher.scorePair.mockReturnValue({
        ...baseScore,
        band: 'auto',
        sameSource: false,
        keepSeparate: false,
      });

      const result = await buildSweep(db).run({
        entityIds: ['a1'],
        autoMerge: false,
      });

      expect(entityMergeService.mergeEntities).not.toHaveBeenCalled();
      expect(result.queued).toBe(1);
      expect(result.autoMerged).toBe(0);
    });

    it('never pairs a contact with itself', async () => {
      const { db } = fakeDb([contact('a1')]);
      blockingKeyService.getCandidates.mockReturnValue(['a1']);

      await buildSweep(db).run({ entityIds: ['a1'] });

      expect(matcher.scorePair).not.toHaveBeenCalled();
    });

    it('does not queue a second group for a pair already pending', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      duplicateGroupRepo.findPendingGroupByEntityIds.mockResolvedValue({
        id: 'existing',
      });
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({ entityIds: ['a2'] });

      expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
      expect(result.queued).toBe(0);
    });

    it('queues nothing when no candidate scores above the review threshold', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      matcher.scorePair.mockReturnValue({
        ...reviewScore,
        overall: 0.2,
        band: 'no_match',
      });

      const result = await buildSweep(db).run({ entityIds: ['a1'] });

      expect(duplicateGroupRepo.create).not.toHaveBeenCalled();
      expect(result.queued).toBe(0);
    });

    it('caps the candidate fan-out like the full sweep', async () => {
      const { db } = fakeDb([
        contact('a1'),
        ...['b1', 'b2', 'b3'].map((id) => contact(id)),
      ]);
      blockingKeyService.getCandidates.mockReturnValue(['b1', 'b2', 'b3']);
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({
        entityIds: ['a1'],
        maxCandidatesPerContact: 2,
      });

      expect(result.truncatedCandidates).toBe(1);
      expect(matcher.scorePair).toHaveBeenCalledTimes(2);
    });

    it('skips a missing contact and isolates a failing one', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      targeted.recomputeForEntity.mockImplementation((id: string) => {
        if (id === 'boom') throw new Error('key write failed');
        return true;
      });
      matcher.scorePair.mockReturnValue(reviewScore);

      const result = await buildSweep(db).run({
        entityIds: ['boom', 'gone', 'a1'],
      });

      expect(result.scanned).toBe(3);
      expect(result.queued).toBe(1);
    });

    it('stops at an aborted signal', async () => {
      const { db } = fakeDb([contact('a1'), contact('a2')]);
      const controller = new AbortController();
      controller.abort();

      const result = await buildSweep(db).run({
        entityIds: ['a1'],
        signal: controller.signal,
      });

      expect(result.cancelled).toBe(true);
      expect(targeted.recomputeForEntity).not.toHaveBeenCalled();
    });
  });
});

/**
 * The backfill's null-key repair predicate is SQL over `properties` JSON, so
 * it is exercised against real SQLite (KG schema + the blocking-keys
 * migration) with the real BlockingKeyService/Repository. Only the matcher,
 * merge service and group repo stay fakes — the sweep proper is not under
 * test here.
 */
describe('HistoricalDedupSweep blocking-key repair (real SQLite)', () => {
  let db: Database.Database;
  let access: IDatabaseAccess;
  let blockingKeyService: RealBlockingKeyService;
  let upsertSpy: ReturnType<typeof vi.spyOn>;
  let scorePair: ReturnType<typeof vi.fn>;
  let sweep: HistoricalDedupSweep;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upContactBlockingKeys(db as never);
    upContactBlockingKeyValues(db as never);
    access = {
      all: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...params),
      get: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).get(...params),
      prepare: (sql: string) => db.prepare(sql),
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as unknown as IDatabaseAccess;
    blockingKeyService = new RealBlockingKeyService({
      repo: new BlockingKeyRepository(access),
    });
    // DW-345: the backfill writes through one batched repository call.
    upsertSpy = vi.spyOn(BlockingKeyRepository.prototype, 'upsertMany');
    scorePair = vi.fn().mockReturnValue({
      overall: 0.1,
      isDuplicate: false,
      fieldScores: {},
      fieldBreakdown: [],
      band: 'no_match',
      sameSource: false,
      keepSeparate: false,
    });
    sweep = new HistoricalDedupSweep({
      db: access,
      matcher: { scorePair } as unknown as UnifiedDedupMatcher,
      blockingKeyService,
      duplicateGroupRepo: {
        findPendingGroupByEntityIds: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        addMember: vi.fn(),
      } as unknown as DuplicateGroupRepository,
      entityMergeService: {
        mergeEntities: vi.fn(),
      } as unknown as EntityMergeService,
    });
  });

  afterEach(() => {
    upsertSpy.mockRestore();
    db.close();
  });

  /** Seeds a Contact; `properties` is raw text so malformed JSON can be planted. */
  function seedContact(id: string, properties: string | null): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, 'Contact', ?, ?, 1)`
    ).run(id, id, properties);
  }

  /** The row the pre-fix create tap wrote for a plural-shape contact. */
  function seedNullKeyRow(id: string): void {
    new BlockingKeyRepository(access).upsert(id, {
      emailNorm: null,
      phoneE164: null,
      nameDm: 'JN',
      companyDomain: null,
      linkedinUrlNorm: null,
    });
  }

  function keysOf(id: string) {
    return db
      .prepare(
        'SELECT email_norm, phone_e164 FROM contact_blocking_keys WHERE entity_id = ?'
      )
      .get(id) as { email_norm: string | null; phone_e164: string | null };
  }

  function upsertedIds(): string[] {
    return upsertSpy.mock.calls.flatMap(([entries]) =>
      (entries as Array<{ entityId: string }>).map((entry) => entry.entityId)
    );
  }

  it('re-keys a row with null email/phone keys when properties carry plural emails[]/phones[]', async () => {
    seedContact(
      'c1',
      JSON.stringify({
        first_name: 'Jane',
        last_name: 'Plural',
        emails: [
          { address: 'other@example.com', type: 'other', is_primary: false },
          { address: 'Jane+Work@Example.com', type: 'work', is_primary: true },
        ],
        phones: [{ number: '079 123 45 67', type: 'mobile', is_primary: true }],
      })
    );
    seedNullKeyRow('c1');

    await sweep.run({ batchSize: 10 });

    expect(upsertedIds()).toEqual(['c1']);
    expect(keysOf('c1')).toEqual({
      email_norm: 'jane@example.com',
      phone_e164: '+41791234567',
    });
  });

  it('repairs a row that has its email key but a null phone key', async () => {
    seedContact(
      'c1',
      JSON.stringify({ email: 'a@example.com', phones: ['+41 79 555 66 77'] })
    );
    blockingKeyService.upsertForEntity('c1', { email: 'a@example.com' });
    upsertSpy.mockClear();

    await sweep.run({ batchSize: 10 });

    expect(upsertedIds()).toEqual(['c1']);
    expect(keysOf('c1')).toEqual({
      email_norm: 'a@example.com',
      phone_e164: '+41795556677',
    });
  });

  it('makes two contacts that share only a plural email blocking candidates of each other', async () => {
    for (const [id, first] of [
      ['c1', 'Anna'],
      ['c2', 'Zoe'],
    ] as const) {
      seedContact(
        id,
        JSON.stringify({
          first_name: first,
          last_name: id,
          emails: [{ address: 'shared@example.com', is_primary: true }],
        })
      );
      seedNullKeyRow(id);
    }

    await sweep.run({ batchSize: 10 });

    expect(scorePair).toHaveBeenCalledTimes(1);
    expect(scorePair.mock.calls[0][2]).toEqual({ aId: 'c1', bId: 'c2' });
  });

  it('is idempotent: a repaired row and a contact without a usable email/phone are never re-selected', async () => {
    seedContact('c1', JSON.stringify({ emails: ['a@example.com'] }));
    seedNullKeyRow('c1');
    // No email/phone at all, blank values, and a phone the normalizer
    // cannot key (no digit before its extension marker): the rows must stay
    // null-keyed without being re-selected on every run.
    seedContact('c2', JSON.stringify({ first_name: 'No', last_name: 'Keys' }));
    seedNullKeyRow('c2');
    seedContact(
      'c3',
      JSON.stringify({
        email: '  ',
        emails: [],
        phones: [{ number: 'ext 12' }],
      })
    );
    seedNullKeyRow('c3');

    await sweep.run({ batchSize: 1 });
    expect(upsertedIds()).toEqual(['c1']);

    upsertSpy.mockClear();
    await sweep.run({ batchSize: 1 });
    expect(upsertedIds()).toEqual([]);
    expect(keysOf('c2')).toEqual({ email_norm: null, phone_e164: null });
    expect(keysOf('c3')).toEqual({ email_norm: null, phone_e164: null });
  });

  it('does not let a malformed or non-object properties row break the backfill query', async () => {
    // 'a*' ids sort before the repairable contact, so the scan must get past them.
    seedContact('a1', 'not json{');
    seedNullKeyRow('a1');
    seedContact('a2', '');
    seedNullKeyRow('a2');
    seedContact('a3', null);
    seedNullKeyRow('a3');
    seedContact('a4', '"just a string"');
    seedNullKeyRow('a4');
    seedContact('a5', JSON.stringify({ emails: 'not-an-array@example.com' }));
    seedNullKeyRow('a5');
    seedContact(
      'c1',
      JSON.stringify({ emails: [{ value: 'c1@example.com' }] })
    );
    seedNullKeyRow('c1');

    const result = await sweep.run({ batchSize: 10 });

    expect(result.cancelled).toBe(false);
    expect(upsertedIds()).toEqual(['c1']);
    expect(keysOf('c1').email_norm).toBe('c1@example.com');
  });

  it('DW-340: re-keys a row keyed before the child table (email key, no child rows) once', async () => {
    seedContact(
      'c1',
      JSON.stringify({
        email: 'main@example.com',
        emails: ['other@example.com'],
      })
    );
    // Pre-child-table row: parent email key only, no child rows.
    db.prepare(
      `INSERT INTO contact_blocking_keys (entity_id, email_norm, updated_at)
       VALUES ('c1', 'main@example.com', 0)`
    ).run();
    // A contact without any email/phone key is never selected by this branch.
    seedContact('c2', JSON.stringify({ first_name: 'No', last_name: 'Mail' }));
    seedNullKeyRow('c2');
    upsertSpy.mockClear();

    await sweep.run({ batchSize: 10 });

    expect(upsertedIds()).toEqual(['c1']);
    expect(new BlockingKeyRepository(access).getKeyValues('c1').emails).toEqual(
      ['main@example.com', 'other@example.com']
    );

    upsertSpy.mockClear();
    await sweep.run({ batchSize: 10 });
    expect(upsertedIds()).toEqual([]);
  });

  it('still backfills a contact that has no blocking-key row at all', async () => {
    seedContact('c1', JSON.stringify({ first_name: 'No', last_name: 'Row' }));

    await sweep.run({ batchSize: 10 });

    expect(upsertedIds()).toEqual(['c1']);
    expect(keysOf('c1')).toEqual({ email_norm: null, phone_e164: null });
  });

  it('DW-282: the backfill keys from stored state — an Email-entity email is not wiped by a properties-only rewrite', async () => {
    seedContact('c1', JSON.stringify({ first_name: 'Grace' }));
    const storedStateService = new RealBlockingKeyService({
      repo: new BlockingKeyRepository(access),
      contactRelationRepo: {
        findHydrationRowsForContacts: () => [
          {
            contact_id: 'c1',
            relation_type: 'has_email',
            relation_properties: '{"is_primary":true}',
            entity_id: 'e1',
            entity_name: 'grace@navy.ch',
            entity_properties: '{"address":"grace@navy.ch"}',
          },
        ],
      },
    });
    const storedStateSweep = new HistoricalDedupSweep({
      db: access,
      matcher: { scorePair } as unknown as UnifiedDedupMatcher,
      blockingKeyService: storedStateService,
      duplicateGroupRepo: {
        findPendingGroupByEntityIds: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        addMember: vi.fn(),
      } as unknown as DuplicateGroupRepository,
      entityMergeService: {
        mergeEntities: vi.fn(),
      } as unknown as EntityMergeService,
    });

    await storedStateSweep.run({ batchSize: 10 });

    expect(keysOf('c1')).toEqual({
      email_norm: 'grace@navy.ch',
      phone_e164: null,
    });
  });

  describe('DW-345: a page contact that is no longer current loses its key rows', () => {
    /** Soft-deletes `id` right after the backfill page was selected. */
    function sweepThatDeletesAfterSelect(id: string): HistoricalDedupSweep {
      const racing = {
        ...access,
        all: async (sql: string, params: unknown[] = []) => {
          const rows = db.prepare(sql).all(...params);
          if (sql.includes('LEFT JOIN contact_blocking_keys')) {
            db.prepare(`UPDATE entities SET is_current = 0 WHERE id = ?`).run(
              id
            );
          }
          return rows;
        },
      } as unknown as IDatabaseAccess;
      return new HistoricalDedupSweep({
        db: racing,
        matcher: { scorePair } as unknown as UnifiedDedupMatcher,
        blockingKeyService,
        duplicateGroupRepo: {
          findPendingGroupByEntityIds: vi.fn().mockResolvedValue(null),
          create: vi.fn(),
          addMember: vi.fn(),
        } as unknown as DuplicateGroupRepository,
        entityMergeService: {
          mergeEntities: vi.fn(),
        } as unknown as EntityMergeService,
      });
    }

    function seedPage(): void {
      seedContact('c1', JSON.stringify({ emails: ['c1@example.com'] }));
      seedNullKeyRow('c1');
      seedContact('c2', JSON.stringify({ emails: ['c2@example.com'] }));
      seedNullKeyRow('c2');
    }

    const childCount = (id: string) =>
      (
        db
          .prepare(
            'SELECT COUNT(*) AS n FROM contact_blocking_key_values WHERE entity_id = ?'
          )
          .get(id) as { n: number }
      ).n;

    it('in the batch path', async () => {
      seedPage();
      db.prepare(
        `INSERT INTO contact_blocking_key_values (entity_id, kind, value)
         VALUES ('c1', 'email', 'stale@example.com')`
      ).run();

      await sweepThatDeletesAfterSelect('c1').run({ batchSize: 10 });

      expect(new BlockingKeyRepository(access).getByEntity('c1')).toBeNull();
      expect(childCount('c1')).toBe(0);
      expect(keysOf('c2').email_norm).toBe('c2@example.com');
    });

    it('in the per-contact fallback path', async () => {
      seedPage();
      seedContact('c3', JSON.stringify({ emails: ['c3@example.com'] }));
      seedNullKeyRow('c3');
      // c3's write fails, so the batch throws and the page goes per contact.
      db.exec(`
        CREATE TRIGGER reject_c3 BEFORE INSERT ON contact_blocking_key_values
        WHEN NEW.entity_id = 'c3'
        BEGIN SELECT RAISE(ABORT, 'c3 rejected'); END;
      `);
      const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});

      try {
        await sweepThatDeletesAfterSelect('c1').run({ batchSize: 10 });

        expect(warn).toHaveBeenCalledWith(
          'HistoricalDedupSweep backfill: batched blocking-key re-key failed; retrying per contact',
          expect.objectContaining({ contacts: 3 })
        );
        expect(error).toHaveBeenCalledWith(
          'HistoricalDedupSweep: blocking-key backfill failed',
          { failedIds: ['c3'] }
        );
        expect(new BlockingKeyRepository(access).getByEntity('c1')).toBeNull();
        expect(childCount('c1')).toBe(0);
        expect(keysOf('c2').email_norm).toBe('c2@example.com');
      } finally {
        error.mockRestore();
        warn.mockRestore();
      }
    });
  });

  it('skips soft-deleted contacts', async () => {
    seedContact('c1', JSON.stringify({ emails: ['a@example.com'] }));
    seedNullKeyRow('c1');
    db.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'c1'`).run();

    await sweep.run({ batchSize: 10 });

    expect(upsertedIds()).toEqual([]);
  });
});
