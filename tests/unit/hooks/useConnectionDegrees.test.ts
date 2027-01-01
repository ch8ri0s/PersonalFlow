/**
 * Tests for useConnectionDegrees hook
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Mock IPC clients
const mockGetConnectionDegrees = vi.fn();
const mockGetConnectionsByDegree = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  searchClient: {
    getConnectionDegrees: (...args: unknown[]) =>
      mockGetConnectionDegrees(...args),
    getConnectionsByDegree: (...args: unknown[]) =>
      mockGetConnectionsByDegree(...args),
  },
}));

import { useConnectionDegrees } from '../../../src/renderer/src/hooks/domain/useConnectionDegrees';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useConnectionDegrees', () => {
  describe('fetchStats', () => {
    it('should fetch connection degree statistics', async () => {
      const mockStats = { degree1: 5, degree2: 12, degree3: 30 };
      mockGetConnectionDegrees.mockResolvedValue({
        success: true,
        data: mockStats,
      });

      const { result } = renderHook(() => useConnectionDegrees());

      expect(result.current.stats).toBeNull();
      expect(result.current.isLoadingStats).toBe(false);

      await act(async () => {
        await result.current.fetchStats('contact-1');
      });

      expect(mockGetConnectionDegrees).toHaveBeenCalledWith({
        entity_id: 'contact-1',
      });
      expect(result.current.stats).toEqual(mockStats);
      expect(result.current.isLoadingStats).toBe(false);
      expect(result.current.statsError).toBeNull();
    });

    it('should handle stats fetch error', async () => {
      mockGetConnectionDegrees.mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchStats('invalid-id');
      });

      expect(result.current.stats).toBeNull();
      expect(result.current.statsError).toBe('Entity not found');
    });

    it('should set loading state during fetch', async () => {
      let resolvePromise: (value: any) => void;
      const promise = new Promise((resolve) => {
        resolvePromise = resolve;
      });
      mockGetConnectionDegrees.mockReturnValue(promise);

      const { result } = renderHook(() => useConnectionDegrees());

      act(() => {
        result.current.fetchStats('contact-1');
      });

      expect(result.current.isLoadingStats).toBe(true);

      await act(async () => {
        resolvePromise!({
          success: true,
          data: { degree1: 1, degree2: 2, degree3: 3 },
        });
      });

      expect(result.current.isLoadingStats).toBe(false);
    });
  });

  describe('fetchConnections', () => {
    it('should fetch 2nd degree connections with via info', async () => {
      const mockConnections = {
        connections: [
          {
            entity: {
              id: 'contact-3',
              entityType: 'Contact',
              properties: { first_name: 'Jane', last_name: 'Smith' },
            },
            degree: 2,
            viaEntities: [
              {
                id: 'company-1',
                entityType: 'Company',
                properties: { name: 'Acme Corp' },
              },
            ],
            viaRelations: ['works_at'],
          },
        ],
        total: 1,
        hasMore: false,
      };

      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: mockConnections,
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(mockGetConnectionsByDegree).toHaveBeenCalledWith({
        entity_id: 'contact-1',
        degree: 2,
        limit: 20,
        offset: 0,
      });

      expect(result.current.connections).toHaveLength(1);
      expect(result.current.connections[0].entity.displayName).toBe(
        'Jane Smith'
      );
      expect(result.current.connections[0].viaEntities[0].displayName).toBe(
        'Acme Corp'
      );
      expect(result.current.currentDegree).toBe(2);
      expect(result.current.totalConnections).toBe(1);
      expect(result.current.hasMore).toBe(false);
    });

    it('should fetch 3rd degree connections with full path', async () => {
      const mockConnections = {
        connections: [
          {
            entity: {
              id: 'contact-4',
              entityType: 'Contact',
              properties: { first_name: 'Bob', last_name: 'Jones' },
            },
            degree: 3,
            viaEntities: [
              {
                id: 'company-1',
                entityType: 'Company',
                properties: { name: 'Acme' },
              },
              {
                id: 'contact-2',
                entityType: 'Contact',
                properties: { first_name: 'Jane', last_name: 'Doe' },
              },
            ],
            viaRelations: ['works_at', 'knows'],
          },
        ],
        total: 1,
        hasMore: false,
      };

      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: mockConnections,
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 3);
      });

      expect(result.current.connections[0].viaEntities).toHaveLength(2);
      expect(result.current.connections[0].viaRelations).toEqual([
        'works_at',
        'knows',
      ]);
      expect(result.current.currentDegree).toBe(3);
    });

    it('should handle pagination with hasMore', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'contact-3',
                entityType: 'Contact',
                properties: { first_name: 'Jane', last_name: 'Smith' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 100,
          hasMore: true,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.hasMore).toBe(true);
      expect(result.current.totalConnections).toBe(100);
    });

    it('should handle connection fetch error', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: false,
        error: 'Failed to fetch connections',
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections).toHaveLength(0);
      expect(result.current.connectionsError).toBe(
        'Failed to fetch connections'
      );
    });
  });

  describe('loadMore', () => {
    it('should load more connections with correct offset', async () => {
      // First load
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-1',
                entityType: 'Contact',
                properties: { first_name: 'A', last_name: 'B' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 40,
          hasMore: true,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections).toHaveLength(1);

      // Load more
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-2',
                entityType: 'Contact',
                properties: { first_name: 'C', last_name: 'D' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 40,
          hasMore: true,
        },
      });

      await act(async () => {
        await result.current.loadMore();
      });

      // Should have called with offset 20
      expect(mockGetConnectionsByDegree).toHaveBeenLastCalledWith({
        entity_id: 'contact-1',
        degree: 2,
        limit: 20,
        offset: 20,
      });

      // Should append to existing connections
      expect(result.current.connections).toHaveLength(2);
    });

    it('should not load more when hasMore is false', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [],
          total: 0,
          hasMore: false,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      mockGetConnectionsByDegree.mockClear();

      await act(async () => {
        await result.current.loadMore();
      });

      // Should not call API again
      expect(mockGetConnectionsByDegree).not.toHaveBeenCalled();
    });
  });

  describe('clearConnections', () => {
    it('should clear all connection state', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-1',
                entityType: 'Contact',
                properties: { first_name: 'A', last_name: 'B' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 10,
          hasMore: true,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections).toHaveLength(1);

      act(() => {
        result.current.clearConnections();
      });

      expect(result.current.connections).toHaveLength(0);
      expect(result.current.totalConnections).toBe(0);
      expect(result.current.hasMore).toBe(false);
      expect(result.current.currentDegree).toBeNull();
    });
  });

  describe('entity display names', () => {
    it('should format Contact display name from first_name and last_name', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-1',
                entityType: 'Contact',
                properties: { first_name: 'John', last_name: 'Doe' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 1,
          hasMore: false,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections[0].entity.displayName).toBe('John Doe');
    });

    it('should format Company display name from name property', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'company-1',
                entityType: 'Company',
                properties: { name: 'Acme Corporation' },
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 1,
          hasMore: false,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections[0].entity.displayName).toBe(
        'Acme Corporation'
      );
    });

    it('should handle missing name properties gracefully', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-1',
                entityType: 'Contact',
                properties: {},
              },
              degree: 2,
              viaEntities: [],
              viaRelations: [],
            },
          ],
          total: 1,
          hasMore: false,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());

      await act(async () => {
        await result.current.fetchConnections('contact-1', 2);
      });

      expect(result.current.connections[0].entity.displayName).toBe(
        'Unknown Contact'
      );
    });
  });
  describe('backend entity shape (type, name)', () => {
    it('reads `type` and falls back to `name` for 2nd/3rd degree rows', async () => {
      mockGetConnectionsByDegree.mockResolvedValue({
        success: true,
        data: {
          connections: [
            {
              entity: {
                id: 'c-9',
                type: 'Contact',
                name: 'Nora Vale',
                properties: {},
              },
              degree: 3,
              viaEntities: [
                {
                  id: 'co-1',
                  type: 'Company',
                  name: 'Vale Works',
                  properties: {},
                },
                {
                  id: 'c-2',
                  type: 'Contact',
                  name: 'Ignored',
                  properties: { first_name: 'Ada', last_name: 'Lind' },
                },
              ],
              viaRelations: ['works_at', 'knows'],
            },
          ],
          total: 1,
          hasMore: false,
        },
      });

      const { result } = renderHook(() => useConnectionDegrees());
      await act(async () => {
        await result.current.fetchConnections('contact-1', 3);
      });

      const [conn] = result.current.connections;
      expect(conn.entity).toMatchObject({
        entityType: 'Contact',
        displayName: 'Nora Vale',
      });
      expect(conn.viaEntities[0]).toMatchObject({
        entityType: 'Company',
        displayName: 'Vale Works',
      });
      expect(conn.viaEntities[1]).toMatchObject({
        entityType: 'Contact',
        displayName: 'Ada Lind',
      });
    });
  });
});
