// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests — SemanticSearchService vector search threshold plumbing.
 *
 * Regression coverage for the wrong similarity→distance conversion bug:
 * `vectorSemanticSearch` used to compute `distanceThreshold: 1/similarity - 1`
 * (an L2 formula) and hand it to `IVectorRepository.searchSimilar`, even
 * though the repository's own documented mapping is cosine distance =
 * 2*(1-similarity) and `distanceThreshold` is deprecated in favor of the
 * repository-computed `similarityThreshold` option. For threshold 0.7 the
 * old formula silently filtered out every entity with similarity in
 * [0.70, 0.786), which is not the "at least 0.7 similar" contract callers
 * expect.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { TransformersService } from '../../../../../src/services/kg/TransformersService';
import type {
  IVectorRepository,
  VectorSearchOptions,
} from '../../../../../src/repositories/interfaces/IVectorRepository';
import { SemanticSearchService } from '../../../../../src/services/kg/search/SemanticSearchService';
import { createMockVectorRepository } from '../../../../helpers/mock-vector-repository';

function makeMockDb(): IDatabaseAccess {
  return {
    db: { prepare: vi.fn() } as any,
    prepare: vi.fn().mockReturnValue({ all: () => [], get: () => undefined }),
    all: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue(undefined),
    run: vi.fn().mockResolvedValue({ changes: 0, lastInsertRowid: 0 }),
    withTransaction: vi.fn().mockImplementation((fn: () => any) => fn()),
    beginTransaction: vi.fn(),
    commit: vi.fn(),
    commitTransaction: vi.fn(),
    rollback: vi.fn(),
    rollbackTransaction: vi.fn(),
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
  } as unknown as IDatabaseAccess;
}

function makeMockTransformers(): TransformersService {
  return {
    generateEmbedding: vi.fn().mockResolvedValue({
      success: true,
      data: { embedding: new Float32Array(384).fill(0.1) },
    }),
  } as unknown as TransformersService;
}

// Captures VectorSearchOptions passed to searchSimilar across all calls.
function makeMockVectorRepository(): {
  repo: IVectorRepository;
  capturedOptions: VectorSearchOptions[];
} {
  const capturedOptions: VectorSearchOptions[] = [];
  const repo = createMockVectorRepository({
    searchSimilar: vi
      .fn()
      .mockImplementation((_emb: Float32Array, opts: VectorSearchOptions) => {
        capturedOptions.push(opts);
        return Promise.resolve([]);
      }),
  });
  return { repo, capturedOptions };
}

describe('SemanticSearchService — vector search threshold plumbing', () => {
  let db: IDatabaseAccess;
  let transformers: TransformersService;

  beforeEach(() => {
    db = makeMockDb();
    transformers = makeMockTransformers();
  });

  it('passes the raw similarity_threshold under similarityThreshold, not a distance formula', async () => {
    const { repo, capturedOptions } = makeMockVectorRepository();
    const service = new SemanticSearchService(db, transformers, repo);

    await service.vectorSemanticSearch({
      query: 'Alice',
      use_embeddings: true,
      similarity_threshold: 0.7,
    });

    expect(capturedOptions).toHaveLength(1);
    expect(capturedOptions[0].similarityThreshold).toBe(0.7);

    // Must NOT reintroduce the old L2 formula (1/threshold - 1 ≈ 0.4286)
    // via distanceThreshold, deprecated or otherwise.
    expect(capturedOptions[0].distanceThreshold).toBeUndefined();
  });

  it('is undefined-safe: passes similarityThreshold: undefined when no threshold is given', async () => {
    const { repo, capturedOptions } = makeMockVectorRepository();
    const service = new SemanticSearchService(db, transformers, repo);

    await service.vectorSemanticSearch({
      query: 'Alice',
      use_embeddings: true,
    });

    expect(capturedOptions).toHaveLength(1);
    expect(capturedOptions[0].similarityThreshold).toBeUndefined();
    expect(capturedOptions[0].distanceThreshold).toBeUndefined();
  });

  it('forwards limit and entityType alongside the similarity threshold', async () => {
    const { repo, capturedOptions } = makeMockVectorRepository();
    const service = new SemanticSearchService(db, transformers, repo);

    await service.vectorSemanticSearch({
      query: 'Alice',
      use_embeddings: true,
      similarity_threshold: 0.95,
      limit: 5,
      entity_types: ['Contact'],
    });

    expect(capturedOptions[0]).toMatchObject({
      limit: 5,
      similarityThreshold: 0.95,
      entityType: 'Contact',
    });
  });
});

describe('SemanticSearchService — hidden kinds (M9, AC-208)', () => {
  it('never returns a Task, even with no type filter', () => {
    const service = new SemanticSearchService(
      makeMockDb(),
      makeMockTransformers()
    );
    const matches = (type: string, filter?: string[]) =>
      (service as any).matchesEntityTypeFilter({ type }, filter);
    expect(matches('Task')).toBe(false);
    expect(matches('Task', ['Task'])).toBe(false);
    expect(matches('Contact')).toBe(true);
    expect(matches('Contact', ['Company'])).toBe(false);
  });
});
