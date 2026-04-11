/**
 * Tests for useContactTextSearch hook
 *
 * Covers Story 3.1: Text Search for Contacts
 * - AC #1: Results appear within 100ms across name, email, company, job title, notes
 * - AC #2: Fuzzy matching with highlighted characters
 * - AC #3: Company name search and highlighting
 * - AC #4: Empty results state with create option
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContactTextSearch } from '../../../src/renderer/src/hooks/domain/useContactTextSearch';

// Mock searchClient from IPC clients
const mockSearchClient = vi.hoisted(() => ({
  fullText: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: mockSearchClient,
}));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockSearchClient.fullText.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useContactTextSearch', () => {
  describe('basic functionality', () => {
    it('should initialize with empty results and no loading state', () => {
      const { result } = renderHook(() => useContactTextSearch());

      expect(result.current.results).toEqual([]);
      expect(result.current.isSearching).toBe(false);
      expect(result.current.searchQuery).toBe('');
      expect(result.current.error).toBeNull();
    });

    it('should debounce search queries', async () => {
      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useContactTextSearch());

      // Type multiple characters quickly
      act(() => {
        result.current.setSearchQuery('J');
      });
      act(() => {
        result.current.setSearchQuery('Jo');
      });
      act(() => {
        result.current.setSearchQuery('Joh');
      });

      // Before debounce timeout, should not have called API
      expect(mockSearchClient.fullText).not.toHaveBeenCalled();

      // Advance timers past debounce delay and flush promises
      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      // Should have called API once with final query
      expect(mockSearchClient.fullText).toHaveBeenCalledTimes(1);
      expect(mockSearchClient.fullText).toHaveBeenCalledWith({
        query: 'Joh',
        entityTypes: ['Contact', 'Company'],
        limit: 50,
      });
    });

    it('should not search for empty queries', async () => {
      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.fullText).not.toHaveBeenCalled();
      expect(result.current.results).toEqual([]);
    });

    it('should not search for queries shorter than minimum length', async () => {
      const { result } = renderHook(() =>
        useContactTextSearch({ minQueryLength: 2 })
      );

      act(() => {
        result.current.setSearchQuery('J');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.fullText).not.toHaveBeenCalled();
    });
  });

  describe('search results (AC #1)', () => {
    it('should return contacts matching search query', async () => {
      const mockResults = [
        {
          entity: {
            id: '1',
            type: 'Contact',
            name: 'John Doe',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              job_title: 'Engineer',
              company: 'Acme Corp',
            },
          },
          score: 10,
        },
        {
          entity: {
            id: '2',
            type: 'Contact',
            name: 'Johnny Smith',
            properties: {
              first_name: 'Johnny',
              last_name: 'Smith',
              job_title: 'Designer',
            },
          },
          score: 8,
        },
      ];

      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('John');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.results).toHaveLength(2);
      expect(result.current.results[0].entity.name).toBe('John Doe');
      expect(result.current.results[1].entity.name).toBe('Johnny Smith');
    });

    it('should indicate searching state during API call', async () => {
      let resolvePromise: (value: any) => void;
      const promise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      mockSearchClient.fullText.mockReturnValue(promise);

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('test');
      });

      // Advance past debounce
      await act(async () => {
        vi.advanceTimersByTime(150);
      });

      // Should be searching while API call is in progress
      expect(result.current.isSearching).toBe(true);

      // Complete the API call
      await act(async () => {
        resolvePromise!({ success: true, data: [] });
        await vi.runAllTimersAsync();
      });

      expect(result.current.isSearching).toBe(false);
    });
  });

  describe('highlight positions (AC #2, #3)', () => {
    it('should include highlight positions for matching characters', async () => {
      const mockResults = [
        {
          entity: {
            id: '1',
            type: 'Contact',
            name: 'John Doe',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
            },
          },
          score: 10,
          highlights: ['name'],
        },
      ];

      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('Joh');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.results[0]).toHaveProperty('highlightRanges');

      // The hook should compute highlight ranges for "Joh" in "John Doe"
      const highlightRanges = result.current.results[0].highlightRanges;
      expect(highlightRanges?.name).toBeDefined();
      // "Joh" matches at position 0-3 in "John"
      expect(highlightRanges?.name).toEqual([[0, 3]]);
    });

    it('should highlight company name when searching by company', async () => {
      const mockResults = [
        {
          entity: {
            id: '1',
            type: 'Contact',
            name: 'Jane Smith',
            properties: {
              first_name: 'Jane',
              last_name: 'Smith',
              company: 'Acme Corporation',
            },
          },
          score: 5,
        },
      ];

      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('Acme');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      const highlightRanges = result.current.results[0].highlightRanges;
      expect(highlightRanges?.company).toEqual([[0, 4]]);
    });
  });

  describe('error handling', () => {
    it('should handle API errors gracefully', async () => {
      mockSearchClient.fullText.mockResolvedValue({
        success: false,
        error: 'Search service unavailable',
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.error).toBe('Search service unavailable');
      expect(result.current.results).toEqual([]);
      expect(result.current.isSearching).toBe(false);
    });

    it('should handle network errors', async () => {
      mockSearchClient.fullText.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.results).toEqual([]);
    });

    it('should clear error when new search succeeds', async () => {
      // First search fails
      mockSearchClient.fullText.mockResolvedValueOnce({
        success: false,
        error: 'Service error',
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('fail');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.error).toBe('Service error');

      // Second search succeeds
      mockSearchClient.fullText.mockResolvedValueOnce({
        success: true,
        data: [],
      });

      act(() => {
        result.current.setSearchQuery('success');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('clear search', () => {
    it('should clear results when clearSearch is called', async () => {
      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: [
          { entity: { id: '1', name: 'Test', properties: {} }, score: 10 },
        ],
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.results).toHaveLength(1);

      act(() => {
        result.current.clearSearch();
      });

      expect(result.current.results).toEqual([]);
      expect(result.current.searchQuery).toBe('');
    });
  });

  describe('configuration options', () => {
    it('should accept custom debounce delay', async () => {
      mockSearchClient.fullText.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useContactTextSearch({ debounceMs: 300 })
      );

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
      });

      // Should not have called yet with 300ms debounce
      expect(mockSearchClient.fullText).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(200);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.fullText).toHaveBeenCalledTimes(1);
    });

    it('should accept custom result limit', async () => {
      mockSearchClient.fullText.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() => useContactTextSearch({ limit: 100 }));

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.fullText).toHaveBeenCalledWith({
        query: 'test',
        entityTypes: ['Contact', 'Company'],
        limit: 100,
      });
    });
  });

  describe('empty results (AC #4)', () => {
    it('should indicate when no results are found', async () => {
      mockSearchClient.fullText.mockResolvedValue({
        success: true,
        data: [],
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('nonexistent');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(result.current.results).toEqual([]);
      expect(result.current.hasSearched).toBe(true);
      expect(result.current.isSearching).toBe(false);
    });
  });
});
