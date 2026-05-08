// SPDX-License-Identifier: EUPL-1.2
/**
 * EmbeddingBackfillService unit tests (Story 45.5).
 *
 * Repository fake exhibits the production semantics: once an entity gets
 * status='pending', it stops appearing in subsequent findWithoutEmbeddings
 * results. This is what makes the backfill loop terminate naturally.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  EmbeddingBackfillService,
  type EmbeddingEnqueuer,
} from '../../../../../src/services/kg/embedding/EmbeddingBackfillService';
import type {
  Entity,
  EntityType,
} from '../../../../../src/services/kg/EntityService.types';
import type { IEntityRepository } from '../../../../../src/repositories/interfaces/IEntityRepository';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

interface SeedEntity {
  id: string;
  type: EntityType;
  embedding_status?: 'none' | 'pending' | 'ready' | 'failed';
  hasEmbedding?: boolean;
}

function makeFakeRepository(
  initial: SeedEntity[]
): {
  repo: IEntityRepository;
  setStatus: (id: string, status: SeedEntity['embedding_status']) => void;
  state: SeedEntity[];
} {
  const state = initial.map((s) => ({ ...s }));

  const eligible = (e: SeedEntity, type?: string): boolean => {
    if (e.hasEmbedding) return false;
    if (
      e.embedding_status === 'pending' ||
      e.embedding_status === 'ready' ||
      e.embedding_status === 'failed'
    )
      return false;
    if (type && e.type !== type) return false;
    return true;
  };

  const findWithoutEmbeddings = vi.fn(
    async (type?: string, limit = 100): Promise<Entity[]> => {
      return state
        .filter((s) => eligible(s, type))
        .slice(0, limit)
        .map(
          (s) =>
            ({
              id: s.id,
              type: s.type,
              name: `Entity ${s.id}`,
              properties: { first_name: 'Seed', last_name: s.id },
            }) as unknown as Entity
        );
    }
  );

  return {
    repo: { findWithoutEmbeddings } as unknown as IEntityRepository,
    setStatus: (id, status) => {
      const e = state.find((s) => s.id === id);
      if (e) e.embedding_status = status;
    },
    state,
  };
}

function makeFakeEnqueuer(opts?: {
  available?: boolean;
  embeddable?: (t: EntityType) => boolean;
  onStatus?: (id: string, status: string) => void;
  onQueue?: (entity: Entity) => void | Promise<void>;
}): EmbeddingEnqueuer {
  const {
    available = true,
    embeddable = (t: EntityType) => t === 'Contact' || t === 'Company',
    onStatus,
    onQueue,
  } = opts ?? {};
  return {
    isAvailable: () => available,
    shouldGenerateEmbedding: (t: EntityType) => embeddable(t),
    updateEmbeddingStatus: vi.fn(async (id, status) => {
      onStatus?.(id, status);
    }),
    queueEmbeddingGeneration: vi.fn(async (entity, _priority) => {
      await onQueue?.(entity);
    }),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('EmbeddingBackfillService.backfillAll', () => {
  it('enqueues every eligible Contact and Company across multiple chunks', async () => {
    // 250 contacts + 50 companies → 3 contact chunks + 1 company chunk @ chunk=100
    const seeds: SeedEntity[] = [
      ...Array.from({ length: 250 }, (_, i) => ({
        id: `c-${i}`,
        type: 'Contact' as EntityType,
      })),
      ...Array.from({ length: 50 }, (_, i) => ({
        id: `co-${i}`,
        type: 'Company' as EntityType,
      })),
    ];
    const { repo, setStatus } = makeFakeRepository(seeds);
    const enqueuer = makeFakeEnqueuer({
      onStatus: (id, status) => setStatus(id, status as any),
    });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    const stats = await svc.backfillAll();

    expect(stats.queued).toBe(300);
    expect(stats.skipped).toBe(0);
    expect(stats.byType.Contact).toEqual({ queued: 250, skipped: 0 });
    expect(stats.byType.Company).toEqual({ queued: 50, skipped: 0 });
    expect(enqueuer.queueEmbeddingGeneration).toHaveBeenCalledTimes(300);
    expect(enqueuer.updateEmbeddingStatus).toHaveBeenCalledTimes(300);
  });

  it('terminates loop because pending entities are excluded from next chunk (idempotency seal)', async () => {
    const seeds: SeedEntity[] = Array.from({ length: 5 }, (_, i) => ({
      id: `c-${i}`,
      type: 'Contact' as EntityType,
    }));
    const { repo, setStatus } = makeFakeRepository(seeds);
    const enqueuer = makeFakeEnqueuer({
      onStatus: (id, status) => setStatus(id, status as any),
    });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    await svc.backfillAll();

    // Two calls per type: first returns the 5 contacts, second returns []
    // because all 5 are now pending. Plus one call for Company (returns []).
    const calls = (
      repo.findWithoutEmbeddings as ReturnType<typeof vi.fn>
    ).mock.calls.map((c) => c[0]);
    expect(calls).toEqual(['Contact', 'Contact', 'Company']);
  });

  it('skips entities the enqueuer says are not embeddable', async () => {
    const seeds: SeedEntity[] = [
      { id: 'c-1', type: 'Contact' },
      { id: 'd-1', type: 'Document' as EntityType }, // not embeddable per default rule
    ];
    const { repo, setStatus } = makeFakeRepository(seeds);
    const enqueuer = makeFakeEnqueuer({
      embeddable: (t) => t === 'Contact', // explicitly exclude Document
      onStatus: (id, status) => setStatus(id, status as any),
    });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    const stats = await svc.backfillAll();

    expect(stats.queued).toBe(1);
    expect(stats.skipped).toBe(0); // Document never appears (not in BACKFILL_TYPES)
    expect(enqueuer.queueEmbeddingGeneration).toHaveBeenCalledTimes(1);
  });

  it('marks entities as skipped (not queued) when queueEmbeddingGeneration throws', async () => {
    const seeds: SeedEntity[] = [
      { id: 'c-good', type: 'Contact' },
      { id: 'c-broken', type: 'Contact' },
    ];
    const { repo, setStatus } = makeFakeRepository(seeds);
    const enqueuer = makeFakeEnqueuer({
      onStatus: (id, status) => {
        // Mark every entity pending so the loop terminates
        setStatus(id, status as any);
      },
      onQueue: async (entity) => {
        if (entity.id === 'c-broken') throw new Error('queue full');
      },
    });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    const stats = await svc.backfillAll();

    expect(stats.queued).toBe(1);
    expect(stats.skipped).toBe(1);
    expect(stats.byType.Contact).toEqual({ queued: 1, skipped: 1 });
  });

  it('returns zero stats and never touches the repo when the embedding service is unavailable', async () => {
    const { repo } = makeFakeRepository([
      { id: 'c-1', type: 'Contact' },
    ]);
    const enqueuer = makeFakeEnqueuer({ available: false });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    const stats = await svc.backfillAll();

    expect(stats).toEqual({ queued: 0, skipped: 0, byType: {} });
    expect(repo.findWithoutEmbeddings).not.toHaveBeenCalled();
    expect(enqueuer.queueEmbeddingGeneration).not.toHaveBeenCalled();
  });

  it('does not touch entities whose status is already pending/ready/failed (repo filter)', async () => {
    const seeds: SeedEntity[] = [
      { id: 'c-fresh', type: 'Contact' },
      { id: 'c-pending', type: 'Contact', embedding_status: 'pending' },
      { id: 'c-ready', type: 'Contact', embedding_status: 'ready', hasEmbedding: true },
      { id: 'c-failed', type: 'Contact', embedding_status: 'failed' },
    ];
    const { repo, setStatus } = makeFakeRepository(seeds);
    const enqueuer = makeFakeEnqueuer({
      onStatus: (id, status) => setStatus(id, status as any),
    });

    const svc = new EmbeddingBackfillService(repo, enqueuer, 100, 0);
    const stats = await svc.backfillAll();

    expect(stats.queued).toBe(1); // only c-fresh
    expect(enqueuer.queueEmbeddingGeneration).toHaveBeenCalledTimes(1);
    const queuedEntity = (
      enqueuer.queueEmbeddingGeneration as ReturnType<typeof vi.fn>
    ).mock.calls[0][0] as Entity;
    expect(queuedEntity.id).toBe('c-fresh');
  });
});
