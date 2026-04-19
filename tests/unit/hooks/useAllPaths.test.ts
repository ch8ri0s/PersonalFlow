/**
 * Tests for useAllPaths hook
 *
 * Story 3.7: View Relationship Chain Between Entities (AC #3)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Mock IPC clients
const mockFindAllPaths = vi.fn();
const mockGetBatch = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    findAllPaths: (...args: unknown[]) => mockFindAllPaths(...args),
  },
  entityDirectClient: {
    getBatch: (...args: unknown[]) => mockGetBatch(...args),
  },
}));

import { useAllPaths } from '../../../src/renderer/src/hooks/domain/useAllPaths';

beforeEach(() => {
  vi.clearAllMocks();

  // Default mock responses
  mockGetBatch.mockResolvedValue({
    success: true,
    data: [
      {
        id: 'contact-1',
        entity_type: 'Contact',
        properties: { first_name: 'John', last_name: 'Doe' },
      },
      {
        id: 'company-1',
        entity_type: 'Company',
        properties: { name: 'Acme Corp' },
      },
      {
        id: 'contact-2',
        entity_type: 'Contact',
        properties: { first_name: 'Jane', last_name: 'Smith' },
      },
    ],
  });
});

describe('useAllPaths', () => {
  describe('initial state', () => {
    it('should initialize with default values', () => {
      const { result } = renderHook(() => useAllPaths());

      expect(result.current.allPaths).toEqual([]);
      expect(result.current.selectedPathIndex).toBe(0);
      expect(result.current.totalPathsFound).toBe(0);
      expect(result.current.found).toBe(false);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.entities).toEqual([]);
      expect(result.current.relations).toEqual([]);
      expect(result.current.degreeOfSeparation).toBe(0);
    });
  });

  describe('searchPaths', () => {
    it('should find all paths between two entities', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-2',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
              ],
            },
          ],
          totalPathsFound: 1,
        },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.found).toBe(true);
      expect(result.current.totalPathsFound).toBe(1);
      expect(result.current.allPaths).toHaveLength(1);
      expect(result.current.degreeOfSeparation).toBe(2);
      expect(mockFindAllPaths).toHaveBeenCalledWith({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 6,
        max_paths: 5,
      });
    });

    it('should find multiple paths and resolve entities', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-2',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
              ],
            },
            {
              path: ['contact-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-3',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'contact-2',
                  relation_type: 'knows',
                },
              ],
            },
          ],
          totalPathsFound: 2,
        },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.found).toBe(true);
      expect(result.current.totalPathsFound).toBe(2);
      expect(result.current.allPaths).toHaveLength(2);

      // First path should have entities resolved
      await waitFor(() => {
        expect(result.current.entities.length).toBeGreaterThan(0);
      });

      expect(result.current.entities[0].name).toBe('John Doe');
      expect(result.current.entities[1].name).toBe('Acme Corp');
      expect(result.current.entities[2].name).toBe('Jane Smith');
    });

    it('should use custom maxDepth and maxPaths', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: { found: false, paths: [], totalPathsFound: 0 },
      });

      const { result } = renderHook(() =>
        useAllPaths({ maxDepth: 4, maxPaths: 3 })
      );

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(mockFindAllPaths).toHaveBeenCalledWith({
        from_entity_id: 'contact-1',
        to_entity_id: 'contact-2',
        max_depth: 4,
        max_paths: 3,
      });
    });

    it('should handle no paths found', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: { found: false, paths: [], totalPathsFound: 0 },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.found).toBe(false);
      expect(result.current.totalPathsFound).toBe(0);
      expect(result.current.allPaths).toEqual([]);
    });

    it('should set error for empty entity IDs', async () => {
      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('', 'contact-2');
      });

      expect(result.current.error).toBe('Both entity IDs are required');
      expect(mockFindAllPaths).not.toHaveBeenCalled();
    });

    it('should set error for same entity IDs', async () => {
      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-1');
      });

      expect(result.current.error).toBe(
        'Source and target entities must be different'
      );
      expect(mockFindAllPaths).not.toHaveBeenCalled();
    });

    it('should handle API errors', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: false,
        error: 'Service unavailable',
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.error).toBe('Service unavailable');
      expect(result.current.found).toBe(false);
    });

    it('should handle thrown errors', async () => {
      mockFindAllPaths.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.found).toBe(false);
    });

    it('should show loading state during search', async () => {
      // Create a promise that we can resolve manually
      let resolvePromise: (value: any) => void;
      const pendingPromise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      mockFindAllPaths.mockReturnValue(pendingPromise);

      const { result } = renderHook(() => useAllPaths());

      // Start search but don't await
      act(() => {
        result.current.searchPaths('contact-1', 'contact-2');
      });

      // Should be loading
      expect(result.current.isLoading).toBe(true);

      // Resolve the promise
      await act(async () => {
        resolvePromise!({
          success: true,
          data: { found: false, paths: [], totalPathsFound: 0 },
        });
      });

      // Should no longer be loading
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('selectPath', () => {
    it('should select a specific path and resolve its entities', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
                {
                  id: 'rel-2',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
              ],
            },
            {
              path: ['contact-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-3',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'contact-2',
                  relation_type: 'knows',
                },
              ],
            },
          ],
          totalPathsFound: 2,
        },
      });

      mockGetBatch
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'contact-1',
              entity_type: 'Contact',
              properties: { first_name: 'John', last_name: 'Doe' },
            },
            {
              id: 'company-1',
              entity_type: 'Company',
              properties: { name: 'Acme Corp' },
            },
            {
              id: 'contact-2',
              entity_type: 'Contact',
              properties: { first_name: 'Jane', last_name: 'Smith' },
            },
          ],
        })
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'contact-1',
              entity_type: 'Contact',
              properties: { first_name: 'John', last_name: 'Doe' },
            },
            {
              id: 'contact-2',
              entity_type: 'Contact',
              properties: { first_name: 'Jane', last_name: 'Smith' },
            },
          ],
        });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.selectedPathIndex).toBe(0);
      expect(result.current.degreeOfSeparation).toBe(2);

      // Select second path
      await act(async () => {
        await result.current.selectPath(1);
      });

      expect(result.current.selectedPathIndex).toBe(1);
      expect(result.current.degreeOfSeparation).toBe(1); // Second path has 1 relation
    });

    it('should not select invalid path index', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'contact-2',
                  relation_type: 'knows',
                },
              ],
            },
          ],
          totalPathsFound: 1,
        },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      await act(async () => {
        await result.current.selectPath(5); // Invalid index
      });

      expect(result.current.selectedPathIndex).toBe(0); // Should remain at 0
    });
  });

  describe('clear', () => {
    it('should clear all results', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'contact-2',
                  relation_type: 'knows',
                },
              ],
            },
          ],
          totalPathsFound: 1,
        },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.found).toBe(true);

      act(() => {
        result.current.clear();
      });

      expect(result.current.allPaths).toEqual([]);
      expect(result.current.selectedPathIndex).toBe(0);
      expect(result.current.totalPathsFound).toBe(0);
      expect(result.current.found).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.entities).toEqual([]);
    });
  });

  describe('relations transformation', () => {
    it('should transform relations to display format', async () => {
      mockFindAllPaths.mockResolvedValue({
        success: true,
        data: {
          found: true,
          paths: [
            {
              path: ['contact-1', 'company-1', 'contact-2'],
              relations: [
                {
                  id: 'rel-1',
                  from_entity_id: 'contact-1',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                  properties: { job_title: 'Engineer' },
                },
                {
                  id: 'rel-2',
                  from_entity_id: 'contact-2',
                  to_entity_id: 'company-1',
                  relation_type: 'works_at',
                },
              ],
            },
          ],
          totalPathsFound: 1,
        },
      });

      const { result } = renderHook(() => useAllPaths());

      await act(async () => {
        await result.current.searchPaths('contact-1', 'contact-2');
      });

      expect(result.current.relations).toHaveLength(2);
      expect(result.current.relations[0]).toEqual({
        id: 'rel-1',
        fromEntityId: 'contact-1',
        toEntityId: 'company-1',
        relationType: 'works_at',
        properties: { job_title: 'Engineer' },
      });
    });
  });
});
