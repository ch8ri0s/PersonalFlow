/**
 * useConnectionPath Hook Tests
 *
 * Story 3.5: Traverse Knowledge Graph for Connections
 *
 * Tests path finding functionality:
 * - Finding direct connections
 * - Finding multi-hop connections
 * - Handling no path found
 * - Error handling
 * - Same entity edge case
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Mock IPC clients
const mockFindPath = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    findPath: (...args: unknown[]) => mockFindPath(...args),
  },
}));

import { useConnectionPath } from '../../../src/renderer/src/hooks/domain/useConnectionPath';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useConnectionPath', () => {
  describe('Initial State', () => {
    it('should start with null result', () => {
      const { result } = renderHook(() => useConnectionPath());

      expect(result.current.result).toBeNull();
      expect(result.current.isSearching).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.searchDurationMs).toBeNull();
    });
  });

  describe('findPath', () => {
    it('should find direct path between connected entities', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'company-1'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
              properties: { job_title: 'Engineer' },
            },
          ],
        },
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'company-1', 3);
      });

      // Assert
      expect(result.current.result).toBeDefined();
      expect(result.current.result?.found).toBe(true);
      expect(result.current.result?.path).toEqual(['contact-1', 'company-1']);
      expect(result.current.result?.relations.length).toBe(1);
      expect(result.current.result?.degreeOfSeparation).toBe(1);

      // Check camelCase transformation
      expect(result.current.result?.relations[0].fromEntityId).toBe(
        'contact-1'
      );
      expect(result.current.result?.relations[0].relationType).toBe('works_at');

      expect(result.current.isSearching).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should find multi-hop path through intermediate entities', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: true,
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
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'contact-2', 3);
      });

      // Assert
      expect(result.current.result?.found).toBe(true);
      expect(result.current.result?.path.length).toBe(3);
      expect(result.current.result?.degreeOfSeparation).toBe(2);
    });

    it('should handle no path found', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: false,
          path: [],
          relations: [],
        },
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'contact-2', 3);
      });

      // Assert
      expect(result.current.result?.found).toBe(false);
      expect(result.current.result?.path).toEqual([]);
      expect(result.current.result?.relations).toEqual([]);
      expect(result.current.result?.degreeOfSeparation).toBe(0);
      expect(result.current.error).toBeNull();
    });

    it('should handle same entity (source = target)', async () => {
      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'contact-1', 3);
      });

      // Assert - should not call API
      expect(mockFindPath).not.toHaveBeenCalled();
      expect(result.current.result?.found).toBe(true);
      expect(result.current.result?.path).toEqual(['contact-1']);
      expect(result.current.result?.degreeOfSeparation).toBe(0);
    });

    it('should handle missing entity IDs', async () => {
      const { result } = renderHook(() => useConnectionPath());

      // Act - empty source
      await act(async () => {
        await result.current.findPath('', 'contact-2', 3);
      });

      // Assert
      expect(mockFindPath).not.toHaveBeenCalled();
      expect(result.current.error).toBe(
        'Both source and target entities are required'
      );
    });

    it('should handle API error', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'contact-2', 3);
      });

      // Assert
      expect(result.current.result).toBeNull();
      expect(result.current.error).toBe('Database connection failed');
    });

    it('should handle exception during search', async () => {
      // Arrange
      mockFindPath.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'contact-2', 3);
      });

      // Assert
      expect(result.current.result).toBeNull();
      expect(result.current.error).toBe('Network error');
    });

    it('should track search duration', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'company-1'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
            },
          ],
        },
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'company-1', 3);
      });

      // Assert
      expect(result.current.searchDurationMs).toBeGreaterThanOrEqual(0);
    });

    it('should set isSearching during search', async () => {
      // Arrange - slow response
      let resolvePromise: (value: any) => void;
      mockFindPath.mockReturnValue(
        new Promise((resolve) => {
          resolvePromise = resolve;
        })
      );

      const { result } = renderHook(() => useConnectionPath());

      // Act - start search
      act(() => {
        result.current.findPath('contact-1', 'company-1', 3);
      });

      // Assert - should be searching
      expect(result.current.isSearching).toBe(true);

      // Complete the search
      await act(async () => {
        resolvePromise!({
          success: true,
          data: { found: false, path: [], relations: [] },
        });
      });

      // Assert - should be done
      expect(result.current.isSearching).toBe(false);
    });
  });

  describe('clearResult', () => {
    it('should clear all state', async () => {
      // Arrange - first perform a search
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'company-1'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
            },
          ],
        },
      });

      const { result } = renderHook(() => useConnectionPath());

      await act(async () => {
        await result.current.findPath('contact-1', 'company-1', 3);
      });

      expect(result.current.result).not.toBeNull();

      // Act - clear
      act(() => {
        result.current.clearResult();
      });

      // Assert
      expect(result.current.result).toBeNull();
      expect(result.current.error).toBeNull();
      expect(result.current.searchDurationMs).toBeNull();
    });
  });

  describe('camelCase Transformation', () => {
    it('should transform snake_case relation properties to camelCase', async () => {
      // Arrange
      mockFindPath.mockResolvedValue({
        success: true,
        data: {
          found: true,
          path: ['contact-1', 'company-1'],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'company-1',
              relation_type: 'works_at',
              properties: { job_title: 'Engineer', start_date: '2023-01-15' },
            },
          ],
        },
      });

      const { result } = renderHook(() => useConnectionPath());

      // Act
      await act(async () => {
        await result.current.findPath('contact-1', 'company-1', 3);
      });

      // Assert
      const relation = result.current.result?.relations[0];
      expect(relation?.fromEntityId).toBe('contact-1');
      expect(relation?.toEntityId).toBe('company-1');
      expect(relation?.relationType).toBe('works_at');
      // Properties are not transformed (they are user data)
      expect(relation?.properties?.job_title).toBe('Engineer');
    });
  });
});
