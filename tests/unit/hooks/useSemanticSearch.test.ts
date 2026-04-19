/**
 * Unit tests for useSemanticSearch hook
 *
 * Story 3.2: Semantic Search Across Knowledge Graph
 * Task 5.1: Unit tests for useSemanticSearch hook
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock IPC clients
const mockSemanticSearch = vi.fn();
const mockFullTextSearch = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    semantic: (...args: unknown[]) => mockSemanticSearch(...args),
    fullText: (...args: unknown[]) => mockFullTextSearch(...args),
  },
}));

import { useSemanticSearch } from '../../../src/renderer/src/hooks/domain/useSemanticSearch';

// Helper to wait for state updates after async operations
async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  vi.useFakeTimers();

  // Reset mocks
  mockSemanticSearch.mockReset();
  mockFullTextSearch.mockReset();

  // Default successful response
  mockSemanticSearch.mockResolvedValue({
    success: true,
    data: [
      {
        entity: { id: '1', type: 'Contact', name: 'John Doe', properties: {} },
        similarity: 0.85,
        score: 85,
      },
      {
        entity: {
          id: '2',
          type: 'Contact',
          name: 'Jane Smith',
          properties: {},
        },
        similarity: 0.72,
        score: 72,
      },
    ],
  });

  mockFullTextSearch.mockResolvedValue({
    success: true,
    data: [
      {
        entity: {
          id: '3',
          type: 'Contact',
          name: 'Bob Wilson',
          properties: {},
        },
      },
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useSemanticSearch', () => {
  describe('Basic Functionality', () => {
    it('should initialize with empty results and not searching', () => {
      const { result } = renderHook(() => useSemanticSearch());

      expect(result.current.results).toEqual([]);
      expect(result.current.isSearching).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.hasFallbackResults).toBe(false);
      expect(result.current.embeddingsAvailable).toBe(true);
    });

    it('should not search when query is too short', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('ab');
      });

      await vi.runAllTimersAsync();

      expect(mockSemanticSearch).not.toHaveBeenCalled();
      expect(result.current.results).toEqual([]);
    });

    it('should search when query meets minimum length', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      // Advance past debounce
      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).toHaveBeenCalledWith({
        query: 'healthcare',
        entity_types: [],
        limit: 20,
        threshold: 0.7,
      });
    });

    it('should return results with similarity scores', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('people in healthcare');
      });

      // Advance past debounce and wait for promise resolution
      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.results).toHaveLength(2);
      expect(result.current.results[0].similarity).toBe(0.85);
      expect(result.current.results[0].score).toBe(85);
      expect(result.current.results[1].similarity).toBe(0.72);
    });
  });

  describe('Debouncing (AC #2: Performance)', () => {
    it('should debounce search calls', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('he');
      });
      act(() => {
        result.current.search('heal');
      });
      act(() => {
        result.current.search('health');
      });
      act(() => {
        result.current.search('healthcare');
      });

      // Before debounce completes
      await vi.advanceTimersByTimeAsync(200);
      expect(mockSemanticSearch).not.toHaveBeenCalled();

      // After debounce completes
      await vi.advanceTimersByTimeAsync(200);
      expect(mockSemanticSearch).toHaveBeenCalledTimes(1);
      expect(mockSemanticSearch).toHaveBeenCalledWith(
        expect.objectContaining({ query: 'healthcare' })
      );
    });

    it('should use custom debounce time', async () => {
      const { result } = renderHook(() =>
        useSemanticSearch({ debounceMs: 500 })
      );

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(400);
      expect(mockSemanticSearch).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(200);
      expect(mockSemanticSearch).toHaveBeenCalled();
    });

    it('should track search duration', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.searchDurationMs).not.toBeNull();
      expect(result.current.searchDurationMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Fallback Behavior (AC #3)', () => {
    it('should fall back to text search when semantic search returns empty', async () => {
      mockSemanticSearch.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('unknown query');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(mockFullTextSearch).toHaveBeenCalled();
      expect(result.current.hasFallbackResults).toBe(true);
    });

    it('should fall back to text search when semantic search fails', async () => {
      mockSemanticSearch.mockRejectedValueOnce(
        new Error('Embedding service unavailable')
      );

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(mockFullTextSearch).toHaveBeenCalled();
      expect(result.current.hasFallbackResults).toBe(true);
      expect(result.current.embeddingsAvailable).toBe(false);
    });

    it('should mark results as fallback when from text search', async () => {
      mockSemanticSearch.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.results.length).toBeGreaterThan(0);
      expect(result.current.results[0].isFallback).toBe(true);
    });

    it('should set embeddingsAvailable to false when embeddings not available', async () => {
      mockSemanticSearch.mockResolvedValueOnce({
        success: false,
        error: 'Embedding service not available',
      });

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.embeddingsAvailable).toBe(false);
    });
  });

  describe('Options', () => {
    it('should pass entity types to search', async () => {
      const { result } = renderHook(() =>
        useSemanticSearch({ entityTypes: ['Contact', 'Company'] })
      );

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'healthcare',
          entity_types: ['Contact', 'Company'],
        })
      );
    });

    it('should use custom similarity threshold', async () => {
      const { result } = renderHook(() =>
        useSemanticSearch({ threshold: 0.9 })
      );

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'healthcare',
          threshold: 0.9,
        })
      );
    });

    it('should use custom limit', async () => {
      const { result } = renderHook(() => useSemanticSearch({ limit: 50 }));

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          query: 'healthcare',
          limit: 50,
        })
      );
    });

    it('should use custom minimum query length', async () => {
      const { result } = renderHook(() =>
        useSemanticSearch({ minQueryLength: 5 })
      );

      act(() => {
        result.current.search('heal');
      });

      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).not.toHaveBeenCalled();
      expect(result.current.results).toEqual([]);

      act(() => {
        result.current.search('health');
      });

      await vi.advanceTimersByTimeAsync(350);

      expect(mockSemanticSearch).toHaveBeenCalled();
    });
  });

  describe('Clear Results', () => {
    it('should clear results when clearResults is called', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.results.length).toBeGreaterThan(0);

      act(() => {
        result.current.clearResults();
      });

      expect(result.current.results).toEqual([]);
      expect(result.current.error).toBeNull();
      expect(result.current.hasFallbackResults).toBe(false);
      expect(result.current.searchDurationMs).toBeNull();
    });

    it('should clear results when query becomes empty', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.results.length).toBeGreaterThan(0);

      act(() => {
        result.current.search('');
      });

      expect(result.current.results).toEqual([]);
    });
  });

  describe('Error Handling', () => {
    it('should set error message when search fails', async () => {
      mockSemanticSearch.mockRejectedValueOnce(new Error('Network error'));
      mockFullTextSearch.mockRejectedValueOnce(
        new Error('Fallback also failed')
      );

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.error).toBe('Network error');
    });

    it('should handle API error response', async () => {
      mockSemanticSearch.mockResolvedValueOnce({
        success: false,
        error: 'Service unavailable',
      });

      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.error).toBe('Service unavailable');
    });
  });

  describe('Loading State', () => {
    it('should set isSearching to false after search completes', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      // Initially not searching
      expect(result.current.isSearching).toBe(false);

      act(() => {
        result.current.search('healthcare');
      });

      // Advance past debounce and complete the search
      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      // After search completes, should not be searching
      expect(result.current.isSearching).toBe(false);
      // And should have results
      expect(result.current.results.length).toBeGreaterThan(0);
    });
  });

  describe('Result Count', () => {
    it('should report total results count', async () => {
      const { result } = renderHook(() => useSemanticSearch());

      act(() => {
        result.current.search('healthcare');
      });

      await vi.advanceTimersByTimeAsync(350);
      await flushPromises();

      expect(result.current.totalResults).toBe(2);
    });
  });
});
