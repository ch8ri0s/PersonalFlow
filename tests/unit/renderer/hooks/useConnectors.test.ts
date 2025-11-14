/**
 * useConnectors Hook Tests
 * Tests for unified connector management hook
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useConnectors } from '../../../../src/renderer/src/hooks/app/useConnectors';

// Mock window.kg.invoke
const mockInvoke = vi.fn();
global.window = {
  kg: {
    invoke: mockInvoke,
  },
} as any;

describe('useConnectors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('initialization', () => {
    it('should initialize with empty state', () => {
      const { result } = renderHook(() => useConnectors());

      expect(result.current.connectors).toEqual([]);
      expect(result.current.statuses).toBeInstanceOf(Map);
      expect(result.current.statuses.size).toBe(0);
      expect(result.current.analytics).toBeInstanceOf(Map);
      expect(result.current.analytics.size).toBe(0);
      expect(result.current.loading).toBe(true);
      expect(result.current.error).toBeNull();
    });

    it('should load connectors on mount', async () => {
      const mockConnectors = [
        {
          name: 'gmail',
          displayName: 'Gmail',
          description: 'Gmail integration',
          sourceType: 'email',
          authMethod: 'oauth2',
        },
        {
          name: 'linkedin',
          displayName: 'LinkedIn',
          description: 'LinkedIn integration',
          sourceType: 'social',
          authMethod: 'oauth2',
        },
      ];

      mockInvoke.mockResolvedValueOnce({
        success: true,
        data: mockConnectors,
      });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.connectors).toHaveLength(2);
      expect(result.current.connectors[0].name).toBe('gmail');
      expect(result.current.connectors[1].name).toBe('linkedin');
    });

    it('should handle load error', async () => {
      mockInvoke.mockResolvedValueOnce({
        success: false,
        error: 'Failed to load connectors',
      });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.error).toBe('Failed to load connectors');
      expect(result.current.connectors).toEqual([]);
    });
  });

  describe('connect', () => {
    it('should connect to a connector with credentials', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: true,
          data: { authenticated: true },
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.connect('gmail', {
          client_id: 'test-id',
          client_secret: 'test-secret',
        });
      });

      expect(mockInvoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'gmail',
        credentials: {
          client_id: 'test-id',
          client_secret: 'test-secret',
        },
      });
    });

    it('should handle connection errors', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: false,
          error: 'Authentication failed',
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.connect('gmail', {
          client_id: 'test-id',
        });
      });

      expect(result.current.error).toBe('Authentication failed');
    });
  });

  describe('disconnect', () => {
    it('should disconnect from a connector', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.disconnect('gmail');
      });

      expect(mockInvoke).toHaveBeenCalledWith('connector:disconnect', {
        name: 'gmail',
        integrationId: 'gmail-integration',
      });
    });

    it('should handle disconnect errors', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: false,
          error: 'Failed to disconnect',
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.disconnect('gmail');
      });

      expect(result.current.error).toBe('Failed to disconnect');
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: true,
          data: { healthy: true, latency: 150 },
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      let connectionResult: boolean = false;
      await act(async () => {
        connectionResult = await result.current.testConnection('gmail');
      });

      expect(connectionResult).toBe(true);
      expect(mockInvoke).toHaveBeenCalledWith('connector:test-connection', {
        name: 'gmail',
        integrationId: 'gmail-integration',
      });
    });

    it('should return false for failed connection test', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: false,
          error: 'Connection failed',
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      let connectionResult: boolean = true;
      await act(async () => {
        connectionResult = await result.current.testConnection('gmail');
      });

      expect(connectionResult).toBe(false);
    });
  });

  describe('refresh', () => {
    it('should refresh connector data', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: true,
          data: { items: [{ id: 'msg1' }], hasMore: false },
        });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.refresh('gmail');
      });

      expect(mockInvoke).toHaveBeenCalledWith('connector:sync', {
        name: 'gmail',
        options: {
          integrationId: 'gmail-integration',
          limit: 50,
        },
      });
    });
  });

  describe('status tracking', () => {
    it('should load and track connector status', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: true }); // isAuthenticated

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Wait for status to be loaded
      await waitFor(() => {
        expect(result.current.statuses.size).toBeGreaterThan(0);
      });

      const status = result.current.statuses.get('gmail');
      expect(status).toBeDefined();
      expect(status?.connected).toBe(true);
    });

    it('should update status after connection', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: false }) // initial: not authenticated
        .mockResolvedValueOnce({
          success: true,
          data: { authenticated: true },
        }) // authenticate
        .mockResolvedValueOnce({ success: true, data: true }); // check auth after connect

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      await act(async () => {
        await result.current.connect('gmail', { client_id: 'test' });
      });

      await waitFor(() => {
        const status = result.current.statuses.get('gmail');
        expect(status?.connected).toBe(true);
      });
    });
  });

  describe('analytics tracking', () => {
    it('should load analytics for connectors', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      const mockAnalytics = {
        totalSyncs: 10,
        successfulSyncs: 8,
        failedSyncs: 2,
        successRate: 0.8,
        avgResponseTime: 1500,
        totalDataVolume: 1024,
        lastSync: new Date(),
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: mockAnalytics });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Analytics should be loaded
      await waitFor(() => {
        expect(result.current.analytics.size).toBeGreaterThan(0);
      });

      const analytics = result.current.analytics.get('gmail');
      expect(analytics).toBeDefined();
      expect(analytics?.totalSyncs).toBe(10);
      expect(analytics?.successRate).toBe(0.8);
    });
  });

  describe('auto-refresh', () => {
    it('should auto-refresh analytics every 30 seconds', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockConnectors,
      });

      renderHook(() => useConnectors());

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('connector:list', {});
      });

      // Fast-forward 30 seconds
      act(() => {
        vi.advanceTimersByTime(30000);
      });

      // Should have called list again
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('error handling', () => {
    it('should clear error after successful operation', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({
          success: false,
          error: 'Connection failed',
        })
        .mockResolvedValueOnce({ success: true, data: true });

      const { result } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      // Fail first connection
      await act(async () => {
        await result.current.testConnection('gmail');
      });

      expect(result.current.error).toBe('Connection failed');

      // Succeed second connection
      await act(async () => {
        await result.current.testConnection('gmail');
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('cleanup', () => {
    it('should cleanup interval on unmount', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockConnectors,
      });

      const { unmount } = renderHook(() => useConnectors());

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalled();
      });

      const callCountBeforeUnmount = mockInvoke.mock.calls.length;

      // Unmount the hook
      unmount();

      // Fast-forward time
      act(() => {
        vi.advanceTimersByTime(60000);
      });

      // Should not have made additional calls after unmount
      expect(mockInvoke).toHaveBeenCalledTimes(callCountBeforeUnmount);
    });
  });
});
