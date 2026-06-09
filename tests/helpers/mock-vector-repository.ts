/**
 * Shared IVectorRepository mock for dedup test suites.
 *
 * The vector-repository mock is a large, structurally identical object that was
 * previously copy-pasted across several deduplication test files, which the
 * duplicate-code detector flagged. This standalone helper centralizes the
 * skeleton without pulling in the heavy production facades from
 * `facade-factory.ts`, so even lightweight unit tests can use it.
 *
 * @module tests/helpers/mock-vector-repository
 */

import { vi } from 'vitest';
import type { IVectorRepository } from '../../src/repositories/interfaces/IVectorRepository';

/**
 * Build a fully-stubbed {@link IVectorRepository} mock.
 *
 * Every method is a `vi.fn()` with an inert default so tests can construct the
 * facade and then override only the methods they exercise (typically
 * `searchSimilar`). Pass `overrides` to customize specific methods at the call
 * site.
 */
export function createMockVectorRepository(
  overrides: Partial<IVectorRepository> = {}
): IVectorRepository {
  return {
    searchSimilar: vi.fn().mockResolvedValue([]),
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
      version: '0.0.0',
      supportsANN: false,
      supportsBinaryQuantization: false,
      supportsMetadataFiltering: true,
    }),
    ...overrides,
  } as unknown as IVectorRepository;
}
