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
  contacts: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: mockSearchClient,
}));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockSearchClient.contacts.mockReset();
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
      mockSearchClient.contacts.mockResolvedValue({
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
      expect(mockSearchClient.contacts).not.toHaveBeenCalled();

      // Advance timers past debounce delay and flush promises
      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      // Should have called API once with final query
      expect(mockSearchClient.contacts).toHaveBeenCalledTimes(1);
      expect(mockSearchClient.contacts).toHaveBeenCalledWith({
        query: 'Joh',
        entityTypes: ['Contact', 'Company'],
        limit: 51,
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

      expect(mockSearchClient.contacts).not.toHaveBeenCalled();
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

      expect(mockSearchClient.contacts).not.toHaveBeenCalled();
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

      mockSearchClient.contacts.mockResolvedValue({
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

    it('sends a phone query to the deterministic contacts channel (Story 90.4)', async () => {
      mockSearchClient.contacts.mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'c-ch',
              type: 'Contact',
              name: 'Zoé Muller',
              properties: {},
            },
          },
        ],
      });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('079 123 45 67');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).toHaveBeenCalledWith({
        query: '079 123 45 67',
        entityTypes: ['Contact', 'Company'],
        // One row past the cap of 50 (Story 90.3).
        limit: 51,
      });
      expect(result.current.results.map((r) => r.entity.id)).toEqual(['c-ch']);
      expect(result.current.error).toBeNull();
    });

    it('should indicate searching state during API call', async () => {
      let resolvePromise: (value: any) => void;
      const promise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      mockSearchClient.contacts.mockReturnValue(promise);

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

      mockSearchClient.contacts.mockResolvedValue({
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

      mockSearchClient.contacts.mockResolvedValue({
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
      mockSearchClient.contacts.mockResolvedValue({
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
      mockSearchClient.contacts.mockRejectedValue(new Error('Network error'));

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
      mockSearchClient.contacts.mockResolvedValueOnce({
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
      mockSearchClient.contacts.mockResolvedValueOnce({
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
      mockSearchClient.contacts.mockResolvedValue({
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
      mockSearchClient.contacts.mockResolvedValue({ success: true, data: [] });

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
      expect(mockSearchClient.contacts).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(200);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).toHaveBeenCalledTimes(1);
    });

    it('caps a custom limit at 99 so hasMore still works at the channel max', async () => {
      mockSearchClient.contacts.mockResolvedValue({
        success: true,
        data: Array.from({ length: 100 }, (_, i) => ({
          entity: {
            id: `c${i}`,
            type: 'Contact',
            name: `C${i}`,
            properties: {},
          },
        })),
      });

      const { result } = renderHook(() => useContactTextSearch({ limit: 100 }));

      act(() => {
        result.current.setSearchQuery('test');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).toHaveBeenCalledWith({
        query: 'test',
        entityTypes: ['Contact', 'Company'],
        limit: 100,
      });
      expect(result.current.results).toHaveLength(99);
      expect(result.current.hasMore).toBe(true);
    });

    it('searches only the entity types asked for', async () => {
      mockSearchClient.contacts.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useContactTextSearch({ entityTypes: ['Contact'] })
      );

      act(() => {
        result.current.setSearchQuery('ann');
      });

      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).toHaveBeenCalledWith({
        query: 'ann',
        entityTypes: ['Contact'],
        limit: 51,
      });
    });
  });

  describe('more results (Story 90.3)', () => {
    const hit = (id: string, name: string) => ({
      entity: { id, type: 'Contact', name, properties: {} },
    });

    async function search(
      hook: { current: ReturnType<typeof useContactTextSearch> },
      query: string
    ) {
      act(() => {
        hook.current.setSearchQuery(query);
      });
      await act(async () => {
        vi.advanceTimersByTime(150);
        await vi.runAllTimersAsync();
      });
    }

    it('asks for one row past the cap, shows the cap and flags more', async () => {
      mockSearchClient.contacts.mockResolvedValue({
        success: true,
        data: [hit('a', 'Ann'), hit('b', 'Ben'), hit('c', 'Cy')],
      });
      const { result } = renderHook(() => useContactTextSearch({ limit: 2 }));

      await search(result, '@gmail.com');

      expect(mockSearchClient.contacts).toHaveBeenCalledWith({
        query: '@gmail.com',
        entityTypes: ['Contact', 'Company'],
        limit: 3,
      });
      expect(result.current.results.map((r) => r.entity.id)).toEqual([
        'a',
        'b',
      ]);
      expect(result.current.hasMore).toBe(true);
    });

    it('does not flag more when everything fits, and resets on clear and errors', async () => {
      mockSearchClient.contacts.mockResolvedValueOnce({
        success: true,
        data: [hit('a', 'Ann'), hit('b', 'Ben'), hit('c', 'Cy')],
      });
      const { result } = renderHook(() => useContactTextSearch({ limit: 2 }));
      await search(result, 'a');
      expect(result.current.hasMore).toBe(true);

      act(() => {
        result.current.clearSearch();
      });
      expect(result.current.hasMore).toBe(false);

      mockSearchClient.contacts.mockResolvedValueOnce({
        success: true,
        data: [hit('a', 'Ann'), hit('b', 'Ben'), hit('c', 'Cy')],
      });
      await search(result, 'b');
      expect(result.current.hasMore).toBe(true);
      mockSearchClient.contacts.mockResolvedValueOnce({
        success: false,
        error: 'boom',
      });
      await search(result, 'bo');
      expect(result.current.hasMore).toBe(false);

      mockSearchClient.contacts.mockResolvedValueOnce({
        success: true,
        data: [hit('a', 'Ann'), hit('b', 'Ben'), hit('c', 'Cy')],
      });
      await search(result, 'c');
      expect(result.current.hasMore).toBe(true);
      mockSearchClient.contacts.mockRejectedValueOnce(new Error('down'));
      await search(result, 'cy');
      expect(result.current.hasMore).toBe(false);

      mockSearchClient.contacts.mockResolvedValueOnce({
        success: true,
        data: [hit('a', 'Ann'), hit('b', 'Ben'), hit('c', 'Cy')],
      });
      await search(result, 'd');
      expect(result.current.hasMore).toBe(true);
      act(() => {
        result.current.setSearchQuery('');
      });
      expect(result.current.hasMore).toBe(false);

      mockSearchClient.contacts.mockResolvedValueOnce({
        success: true,
        data: [hit('a', 'Ann')],
      });
      await search(result, 'ann');
      expect(result.current.hasMore).toBe(false);
    });

    it('highlights an accented name from an unaccented query', async () => {
      mockSearchClient.contacts.mockResolvedValue({
        success: true,
        data: [hit('z', 'Chloé Zoé')],
      });
      const { result } = renderHook(() => useContactTextSearch());

      await search(result, 'ZOE');

      expect(result.current.results[0].highlightRanges?.name).toEqual([[6, 9]]);
    });
  });

  describe('refresh (after a merge or bulk delete)', () => {
    const row = (id: string) => ({
      entity: { id, type: 'Contact', name: 'Zz Test', properties: {} },
    });

    it('re-runs the active query and replaces stale results', async () => {
      mockSearchClient.contacts
        .mockResolvedValueOnce({ success: true, data: [row('a'), row('b')] })
        .mockResolvedValueOnce({ success: true, data: [row('a')] });

      const { result } = renderHook(() => useContactTextSearch());

      act(() => {
        result.current.setSearchQuery('Zz');
      });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(result.current.results.map((r) => r.entity.id)).toEqual([
        'a',
        'b',
      ]);

      await act(async () => {
        result.current.refresh();
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).toHaveBeenCalledTimes(2);
      expect(mockSearchClient.contacts).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: 'Zz' })
      );
      expect(result.current.results.map((r) => r.entity.id)).toEqual(['a']);
    });

    it('does nothing when no search is active', async () => {
      const { result } = renderHook(() => useContactTextSearch());

      await act(async () => {
        result.current.refresh();
        await vi.runAllTimersAsync();
      });

      expect(mockSearchClient.contacts).not.toHaveBeenCalled();
    });
  });

  describe('empty results (AC #4)', () => {
    it('should indicate when no results are found', async () => {
      mockSearchClient.contacts.mockResolvedValue({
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
