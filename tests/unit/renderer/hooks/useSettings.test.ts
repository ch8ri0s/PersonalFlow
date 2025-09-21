import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSettings } from '../../../../src/renderer/src/hooks/app/useSettings';
import { logger } from '../../../../src/renderer/src/utils/FrontendLogger';

// Mock the window.api object
const mockApi = {
  invoke: vi.fn(),
};

// Mock the logger
vi.mock('../../../../src/renderer/src/utils/FrontendLogger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('useSettings - Gmail Status Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Setup window.api mock
    global.window = {
      api: mockApi,
    } as any;
  });

  describe('Gmail status loading', () => {
    it('should correctly map Gmail status fields when all data is present', async () => {
      const gmailResponse = {
        success: true,
        data: {
          connected: true,
          email: 'test@gmail.com',
          lastSync: '2025-01-21T10:00:00Z',
        },
      };

      // Mock other API calls that useSettings might make
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(gmailResponse);
        }
        // Return empty responses for other channels
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      // Wait for the effect to complete
      await waitFor(() => {
        expect(result.current.gmailStatus).toBeDefined();
      });

      expect(result.current.gmailStatus).toEqual({
        connected: true,
        email: 'test@gmail.com',
        lastSync: new Date('2025-01-21T10:00:00Z'),
      });

      expect(logger.info).toHaveBeenCalledWith(
        'Gmail status result:',
        gmailResponse
      );
      expect(logger.info).toHaveBeenCalledWith(
        'Setting Gmail status:',
        {
          connected: true,
          email: 'test@gmail.com',
          lastSync: new Date('2025-01-21T10:00:00Z'),
        }
      );
    });

    it('should handle disconnected Gmail status', async () => {
      const gmailResponse = {
        success: true,
        data: {
          connected: false,
          email: undefined,
          lastSync: undefined,
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(gmailResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.gmailStatus).toBeDefined();
      });

      expect(result.current.gmailStatus).toEqual({
        connected: false,
        email: undefined,
        lastSync: undefined,
      });
    });

    it('should handle Gmail status with missing lastSync', async () => {
      const gmailResponse = {
        success: true,
        data: {
          connected: true,
          email: 'test@gmail.com',
          lastSync: null,
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(gmailResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(result.current.gmailStatus).toBeDefined();
      });

      expect(result.current.gmailStatus).toEqual({
        connected: true,
        email: 'test@gmail.com',
        lastSync: undefined,
      });
    });

    it('should handle Gmail status API failure', async () => {
      const gmailResponse = {
        success: false,
        error: 'Failed to get Gmail status',
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(gmailResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('gmail:getStatus');
      });

      // Status should remain undefined or initial state on failure
      expect(result.current.gmailStatus).toBeUndefined();
      expect(logger.warn).toHaveBeenCalledWith(
        'Gmail status check failed:',
        gmailResponse
      );
    });

    it('should handle Gmail status API exception', async () => {
      const error = new Error('Network error');

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.reject(error);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('gmail:getStatus');
      });

      expect(result.current.gmailStatus).toBeUndefined();
      expect(logger.error).toHaveBeenCalledWith(
        'Gmail status not available:',
        error
      );
    });
  });

  describe('handleGmailConnect', () => {
    it('should connect Gmail and refresh status with correct field mapping', async () => {
      const oauthResponse = {
        success: true,
        data: {
          authUrl: 'https://accounts.google.com/o/oauth2/auth',
          state: 'test-state',
        },
      };

      const statusResponse = {
        success: true,
        data: {
          connected: true,
          email: 'newuser@gmail.com',
          lastSync: '2025-01-21T12:00:00Z',
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:startOAuth') {
          return Promise.resolve(oauthResponse);
        }
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(statusResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await act(async () => {
        await result.current.handleGmailConnect();
      });

      await waitFor(() => {
        expect(result.current.gmailStatus?.connected).toBe(true);
      });

      expect(result.current.gmailStatus).toEqual({
        connected: true,
        email: 'newuser@gmail.com',
        lastSync: new Date('2025-01-21T12:00:00Z'),
      });

      expect(mockApi.invoke).toHaveBeenCalledWith('gmail:startOAuth');
      expect(mockApi.invoke).toHaveBeenCalledWith('gmail:getStatus');
    });
  });

  describe('handleGmailDisconnect', () => {
    it('should disconnect Gmail and update status', async () => {
      const disconnectResponse = {
        success: true,
      };

      const statusResponse = {
        success: true,
        data: {
          connected: false,
          email: undefined,
          lastSync: undefined,
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:disconnect') {
          return Promise.resolve(disconnectResponse);
        }
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(statusResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      // Set initial connected state
      act(() => {
        result.current.gmailStatus = {
          connected: true,
          email: 'test@gmail.com',
          lastSync: new Date(),
        };
      });

      await act(async () => {
        await result.current.handleGmailDisconnect();
      });

      await waitFor(() => {
        expect(result.current.gmailStatus?.connected).toBe(false);
      });

      expect(result.current.gmailStatus).toEqual({
        connected: false,
        email: undefined,
        lastSync: undefined,
      });

      expect(mockApi.invoke).toHaveBeenCalledWith('gmail:disconnect');
      expect(mockApi.invoke).toHaveBeenCalledWith('gmail:getStatus');
    });
  });

  describe('refreshGmailStatus', () => {
    it('should refresh Gmail status with correct field mapping', async () => {
      const statusResponse = {
        success: true,
        data: {
          connected: true,
          email: 'refreshed@gmail.com',
          lastSync: '2025-01-21T14:00:00Z',
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(statusResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await act(async () => {
        await result.current.refreshGmailStatus();
      });

      expect(result.current.gmailStatus).toEqual({
        connected: true,
        email: 'refreshed@gmail.com',
        lastSync: new Date('2025-01-21T14:00:00Z'),
      });

      expect(logger.info).toHaveBeenCalledWith(
        'Gmail status result:',
        statusResponse
      );
      expect(logger.info).toHaveBeenCalledWith(
        'Setting Gmail status:',
        {
          connected: true,
          email: 'refreshed@gmail.com',
          lastSync: new Date('2025-01-21T14:00:00Z'),
        }
      );
    });

    it('should handle undefined data fields gracefully', async () => {
      const statusResponse = {
        success: true,
        data: {
          connected: true,
          email: undefined,
          lastSync: undefined,
        },
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'gmail:getStatus') {
          return Promise.resolve(statusResponse);
        }
        return Promise.resolve({ success: true, data: {} });
      });

      const { result } = renderHook(() => useSettings());

      await act(async () => {
        await result.current.refreshGmailStatus();
      });

      expect(result.current.gmailStatus).toEqual({
        connected: true,
        email: undefined,
        lastSync: undefined,
      });
    });
  });
});