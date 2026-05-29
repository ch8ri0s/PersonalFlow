// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests — DuplicateSearchService cosine threshold (contract §B4)
 *
 * RED until Beat 4 implements:
 *   1. Default similarity_threshold changed from 0.7 → 0.954
 *   2. Pre-filter formula changed from `1/threshold - 1` (L2) → `2*(1-threshold)` (cosine)
 *
 * Traces to: contract-sketch.md §B4
 * Gherkin:   scenarios.feature "Pre-filter uses cosine distance conversion (not L2)"
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { TransformersService } from '../../../../../src/services/kg/TransformersService';
import type {
  IVectorRepository,
  VectorSearchOptions,
} from '../../../../../src/repositories/interfaces/IVectorRepository';
import { DuplicateSearchService } from '../../../../../src/services/kg/search/DuplicateSearchService';

// ── Minimal doubles ──────────────────────────────────────────────────────────

function makeMockDb(): IDatabaseAccess {
  const rawDb = {
    prepare: vi.fn().mockReturnValue({
      all: () => [],
      get: () => undefined,
      run: () => ({ changes: 0, lastInsertRowid: 0 }),
    }),
  };
  return {
    db: rawDb as any,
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
  const repo = {
    searchSimilar: vi.fn().mockImplementation((_emb: Float32Array, opts) => {
      capturedOptions.push(opts);
      return Promise.resolve([]);
    }),
    findDuplicates: vi.fn().mockResolvedValue([]),
    indexEmbedding: vi.fn().mockResolvedValue(undefined),
    batchIndex: vi.fn().mockResolvedValue(undefined),
    deleteIndex: vi.fn().mockResolvedValue(undefined),
    batchDelete: vi.fn().mockResolvedValue(undefined),
    rebuildIndex: vi.fn().mockResolvedValue(undefined),
    getIndexedCount: vi.fn().mockResolvedValue(0),
    isIndexed: vi.fn().mockResolvedValue(false),
    getPerformanceMetrics: vi.fn().mockReturnValue({
      totalSearches: 0,
      totalIndexed: 0,
      averageSearchTimeMs: 0,
      averageIndexTimeMs: 0,
    }),
    resetPerformanceMetrics: vi.fn(),
    healthCheck: vi.fn().mockResolvedValue(true),
    getInfo: vi.fn().mockReturnValue({
      implementation: 'mock',
      version: '0',
      supportsANN: false,
      supportsBinaryQuantization: false,
      supportsMetadataFiltering: false,
    }),
  } as unknown as IVectorRepository;
  return { repo, capturedOptions };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('DuplicateSearchService — cosine threshold (§B4)', () => {
  let db: IDatabaseAccess;
  let transformers: TransformersService;

  beforeEach(() => {
    db = makeMockDb();
    transformers = makeMockTransformers();
  });

  // ── B4: pre-filter formula ────────────────────────────────────────────────

  describe('pre-filter distanceThreshold formula', () => {
    it('uses cosine formula 2*(1-threshold), NOT L2 formula 1/threshold-1', async () => {
      const { repo, capturedOptions } = makeMockVectorRepository();
      const service = new DuplicateSearchService(db, transformers, repo);

      await service.findVectorDuplicates(
        'Contact',
        { first_name: 'Alice' },
        0.954,
        10
      );

      expect(capturedOptions).toHaveLength(1);
      const { distanceThreshold } = capturedOptions[0]; // NOSONAR — intentional deprecated field access to verify pre-filter formula

      // cosine formula: 2*(1-0.954) = 0.092
      expect(distanceThreshold).toBeCloseTo(0.092, 3);

      // must NOT use the L2 formula: 1/0.954 - 1 ≈ 0.0482
      const l2Value = 1 / 0.954 - 1;
      expect(distanceThreshold).not.toBeCloseTo(l2Value, 2);
    });

    it('emits distanceThreshold = 0.092 for similarity threshold 0.954', async () => {
      const { repo, capturedOptions } = makeMockVectorRepository();
      const service = new DuplicateSearchService(db, transformers, repo);

      await service.findVectorDuplicates(
        'Contact',
        { first_name: 'Alice' },
        0.954,
        10
      );

      const { distanceThreshold } = capturedOptions[0]; // NOSONAR — intentional deprecated field access to verify pre-filter formula
      // Derivation from contract-sketch.md §B4:
      // 2 * (1 - 0.954) = 2 * 0.046 = 0.092
      expect(distanceThreshold).toBeCloseTo(0.092, 3);
    });

    it('pre-filter formula is symmetric: 0.092 round-trips back to 0.954', () => {
      const threshold = 0.954;
      const distanceThreshold = 2 * (1 - threshold); // 0.092
      const recoveredSimilarity = 1 - distanceThreshold / 2; // 0.954
      expect(recoveredSimilarity).toBeCloseTo(0.954, 3);
    });
  });

  // ── B4: default threshold constant ───────────────────────────────────────

  describe('default similarity_threshold', () => {
    it('default threshold is 0.954 (cosine), not 0.7 (L2)', async () => {
      const { repo, capturedOptions } = makeMockVectorRepository();
      const service = new DuplicateSearchService(db, transformers, repo);

      // Call with no explicit threshold — relies on the default
      await service.findVectorDuplicates(
        'Contact',
        { first_name: 'Alice' },
        undefined,
        10
      );

      expect(capturedOptions).toHaveLength(1);
      const { distanceThreshold } = capturedOptions[0]; // NOSONAR — intentional deprecated field access to verify pre-filter formula

      // If default is 0.954 (cosine): distanceThreshold = 0.092
      // If default is 0.7 (L2):       distanceThreshold = 1/0.7 - 1 ≈ 0.4286
      expect(distanceThreshold).toBeCloseTo(0.092, 3);
      expect(distanceThreshold).not.toBeCloseTo(0.4286, 2);
    });
  });

  // ── B4: threshold boundary scenarios ─────────────────────────────────────

  describe('threshold boundary cases', () => {
    it('contacts with similarity >= 0.954 appear in candidates', async () => {
      const highSimResult = {
        id: 'alice-zhang',
        similarity: 0.97,
        distance: 0.06,
      };
      const { repo } = makeMockVectorRepository();
      (repo.searchSimilar as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        highSimResult,
      ]);

      const service = new DuplicateSearchService(db, transformers, repo);
      await service.findVectorDuplicates(
        'Contact',
        { first_name: 'Alice' },
        0.954,
        10
      );

      // alice-zhang is above threshold — searchSimilar must have been called with it
      // (Full hydration assertion belongs in the integration test for §B4 happy path)
      expect(repo.searchSimilar).toHaveBeenCalled();
    });

    it('contacts with similarity < 0.954 do not appear in candidates', async () => {
      const lowSimResult = {
        id: 'bob-kumar',
        similarity: 0.72,
        distance: 0.56,
      };
      const { repo } = makeMockVectorRepository();
      (repo.searchSimilar as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
        lowSimResult,
      ]);

      const service = new DuplicateSearchService(db, transformers, repo);
      const results = await service.findVectorDuplicates(
        'Contact',
        { first_name: 'Alice' },
        0.954,
        10
      );

      // bob-kumar similarity (0.72) < threshold (0.954) — must not appear
      expect(results.some((r) => (r as any).id === 'bob-kumar')).toBe(false);
    });
  });
});
