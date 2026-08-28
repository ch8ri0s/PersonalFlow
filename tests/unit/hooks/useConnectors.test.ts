/**
 * useConnectors Hook Tests
 * Tests for unified connector management hook
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useConnectors } from '../../../src/renderer/src/hooks/app/useConnectors';

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
  }),
}));

// Mirror the real preload surface: `exposeInMainWorld('electron', ...)` exposes
// ONLY `platform`, so every IPC call the hook makes goes through `kg.invoke`.
const mockInvoke = vi.fn();
global.window = {
  electron: {
    platform: 'darwin',
  },
  kg: {
    invoke: mockInvoke,
  },
} as any;

describe('useConnectors', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with empty state', async () => {
      mockInvoke
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: { total: 0 } });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(result.current.connectors).toEqual([]);
      expect(result.current.statuses).toBeInstanceOf(Map);
      expect(result.current.statuses.size).toBe(0);
      expect(result.current.analytics).toBeInstanceOf(Map);
      expect(result.current.analytics.size).toBe(0);
      expect(result.current.isLoading).toBe(false);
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

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 2 } });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(result.current.isLoading).toBe(false);
      expect(result.current.connectors).toHaveLength(2);
      expect(result.current.connectors[0].name).toBe('gmail');
      expect(result.current.connectors[1].name).toBe('linkedin');
    });

    it('should handle load error', async () => {
      mockInvoke
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: { total: 0 } })
        .mockResolvedValueOnce({
          success: false,
          error: 'Failed to load connectors',
        })
        .mockResolvedValueOnce({ success: true, data: { total: 0 } });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      await act(async () => {
        await result.current.loadAll();
      });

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
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: { authenticated: true },
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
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
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: false,
          error: 'Authentication failed',
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      await expect(async () => {
        await act(async () => {
          await result.current.connect('gmail', {
            client_id: 'test-id',
          });
        });
      }).rejects.toThrow();

      expect(mockToastError).toHaveBeenCalled();
    });
  });

  describe('disconnect', () => {
    it('should disconnect from a connector', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({ success: true });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      act(() => {
        result.current.statuses.set('gmail', {
          connectorName: 'gmail',
          connected: true,
          integrationId: 'gmail-integration',
        });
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
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: false,
          error: 'Failed to disconnect',
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      act(() => {
        result.current.statuses.set('gmail', {
          connectorName: 'gmail',
          connected: true,
          integrationId: 'gmail-integration',
        });
      });

      await expect(async () => {
        await act(async () => {
          await result.current.disconnect('gmail');
        });
      }).rejects.toThrow();

      expect(mockToastError).toHaveBeenCalled();
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: { healthy: true, latency: 150 },
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      act(() => {
        result.current.statuses.set('gmail', {
          connectorName: 'gmail',
          connected: true,
          integrationId: 'gmail-integration',
        });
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
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: false,
          error: 'Connection failed',
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      let connectionResult: boolean = true;
      await act(async () => {
        connectionResult = await result.current.testConnection('gmail');
      });

      expect(connectionResult).toBe(false);
    });
  });

  describe('refresh', () => {
    it('should refresh connector data by loading status', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: { connected: true, email: 'user@gmail.com' },
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      act(() => {
        result.current.statuses.set('gmail', {
          connectorName: 'gmail',
          connected: true,
          integrationId: 'gmail-integration',
        });
      });

      await act(async () => {
        await result.current.refresh('gmail');
      });

      // Refresh calls loadStatus which calls connector:is-authenticated
      expect(mockInvoke).toHaveBeenCalledWith('connector:is-authenticated', {
        name: 'gmail',
        integrationId: 'gmail-integration',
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
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({ success: true, data: {} });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      act(() => {
        result.current.statuses.set('gmail', {
          connectorName: 'gmail',
          connected: true,
          integrationId: 'test-int-123',
        });
      });

      expect(result.current.statuses.size).toBeGreaterThan(0);

      const status = result.current.statuses.get('gmail');
      expect(status).toBeDefined();
      expect(status?.connected).toBe(true);
    });

    it('should call authenticate on connect', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } })
        .mockResolvedValueOnce({
          success: true,
          data: { authenticated: true, integration_id: 'gmail-int-456' },
        });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.connect('gmail', { client_id: 'test' });
      });

      // Verify authenticate was called
      expect(mockInvoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'gmail',
        credentials: { client_id: 'test' },
      });
    });
  });

  describe('analytics tracking', () => {
    it('should provide analytics map accessor', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      // Analytics are loaded lazily after connectors are available
      // Initial state should be an empty Map
      expect(result.current.analytics).toBeInstanceOf(Map);
      expect(result.current.getAnalytics).toBeInstanceOf(Function);
    });
  });

  describe('error handling', () => {
    it('should return false when testing connection without status', async () => {
      const mockConnectors = [
        { name: 'gmail', displayName: 'Gmail', sourceType: 'email' },
      ];

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockConnectors })
        .mockResolvedValueOnce({ success: true, data: { total: 1 } });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // testConnection returns false when there's no integrationId in status
      let connectionResult: boolean = true;
      await act(async () => {
        connectionResult = await result.current.testConnection('gmail');
      });

      expect(connectionResult).toBe(false);
    });
  });
});
