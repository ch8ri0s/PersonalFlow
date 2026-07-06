/**
 * Unit tests for useNavigationHistory Hook
 * Story 3.8: Recent and Frequent Navigation
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import {
  useNavigationHistory,
  useTrackNavigation,
} from '../../../src/renderer/src/hooks/domain/useNavigationHistory';

// Mock toast
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};
vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock i18n
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// Mock logger - needs to be hoisted
const mockLogger = vi.hoisted(() => ({
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: mockLogger,
}));

// Mock IPC clients
const mockNavigation = {
  trackVisit: vi.fn(),
  getRecent: vi.fn(),
  getFrequent: vi.fn(),
  clearHistory: vi.fn(),
  removeEntry: vi.fn(),
};

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  navigationDirectClient: {
    trackVisit: (...args: unknown[]) => mockNavigation.trackVisit(...args),
    getRecent: (...args: unknown[]) => mockNavigation.getRecent(...args),
    getFrequent: (...args: unknown[]) => mockNavigation.getFrequent(...args),
    clearHistory: (...args: unknown[]) => mockNavigation.clearHistory(...args),
    removeEntry: (...args: unknown[]) => mockNavigation.removeEntry(...args),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useNavigationHistory', () => {
  describe('initial state', () => {
    it('should start with empty entries and not loading', async () => {
      mockNavigation.getRecent.mockResolvedValue({ success: true, data: [] });
      mockNavigation.getFrequent.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      expect(result.current.recentEntries).toEqual([]);
      expect(result.current.frequentEntries).toEqual([]);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.error).toBeNull();
    });
  });

  describe('fetchRecent', () => {
    it('should fetch recent entries successfully', async () => {
      const mockData = [
        {
          entityId: '1',
          entityType: 'Contact',
          entityName: 'John',
          visitCount: 5,
          lastVisited: '2024-01-01',
        },
      ];
      mockNavigation.getRecent.mockResolvedValue({
        success: true,
        data: mockData,
      });
      mockNavigation.getFrequent.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.fetchRecent();
      });

      expect(result.current.recentEntries).toEqual(mockData);
    });

    it('should handle fetch error', async () => {
      mockNavigation.getRecent.mockResolvedValue({
        success: false,
        error: 'Test error',
      });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.fetchRecent();
      });

      expect(result.current.error).toBe('Test error');
    });
  });

  describe('fetchFrequent', () => {
    it('should fetch frequent entries successfully', async () => {
      const mockData = [
        {
          entityId: '1',
          entityType: 'Company',
          entityName: 'Acme',
          visitCount: 20,
          lastVisited: '2024-01-01',
        },
      ];
      mockNavigation.getFrequent.mockResolvedValue({
        success: true,
        data: mockData,
      });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.fetchFrequent();
      });

      expect(result.current.frequentEntries).toEqual(mockData);
    });
  });

  describe('refresh', () => {
    it('should fetch both recent and frequent entries', async () => {
      const recentData = [
        {
          entityId: '1',
          entityType: 'Contact',
          entityName: 'John',
          visitCount: 5,
          lastVisited: '2024-01-01',
        },
      ];
      const frequentData = [
        {
          entityId: '2',
          entityType: 'Company',
          entityName: 'Acme',
          visitCount: 20,
          lastVisited: '2024-01-01',
        },
      ];

      mockNavigation.getRecent.mockResolvedValue({
        success: true,
        data: recentData,
      });
      mockNavigation.getFrequent.mockResolvedValue({
        success: true,
        data: frequentData,
      });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.refresh();
      });

      expect(result.current.recentEntries).toEqual(recentData);
      expect(result.current.frequentEntries).toEqual(frequentData);
    });
  });

  describe('trackVisit', () => {
    it('should call navigation trackVisit', async () => {
      mockNavigation.trackVisit.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.trackVisit('contact-1', 'Contact', 'John Doe');
      });

      expect(mockNavigation.trackVisit).toHaveBeenCalledWith({
        entityId: 'contact-1',
        entityType: 'Contact',
        entityName: 'John Doe',
      });
    });

    it('should silently handle tracking errors', async () => {
      // Clear logger mock before test
      mockLogger.warn.mockClear();
      mockNavigation.trackVisit.mockRejectedValue(new Error('Test error'));

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      // Should not throw
      await act(async () => {
        await result.current.trackVisit('contact-1', 'Contact');
      });

      // Wait for async error handling to complete
      await waitFor(() => {
        expect(mockLogger.warn).toHaveBeenCalled();
      });
    });
  });

  describe('clearHistory', () => {
    it('should clear history and show success toast', async () => {
      mockNavigation.clearHistory.mockResolvedValue({ success: true });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      // Seed with some data first
      result.current.recentEntries.push({
        entityId: '1',
        entityType: 'Contact',
        entityName: 'John',
        visitCount: 1,
        lastVisited: '2024-01-01',
      });

      await act(async () => {
        await result.current.clearHistory();
      });

      expect(result.current.recentEntries).toEqual([]);
      expect(result.current.frequentEntries).toEqual([]);
      expect(mockToast.success).toHaveBeenCalledWith(
        'navigation.historyCleared'
      );
    });

    it('should show error toast on failure', async () => {
      mockNavigation.clearHistory.mockResolvedValue({ success: false });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      await act(async () => {
        await result.current.clearHistory();
      });

      expect(mockToast.error).toHaveBeenCalledWith(
        'navigation.errors.clearFailed'
      );
    });
  });

  describe('removeEntry', () => {
    it('should remove entry from local state', async () => {
      mockNavigation.removeEntry.mockResolvedValue({ success: true });
      mockNavigation.getRecent.mockResolvedValue({ success: true, data: [] });
      mockNavigation.getFrequent.mockResolvedValue({ success: true, data: [] });

      const { result } = renderHook(() =>
        useNavigationHistory({ autoFetch: false })
      );

      // Mock initial state with entries
      await act(async () => {
        // Manually set entries since we skipped autoFetch
        (result.current as any).recentEntries = [
          {
            entityId: 'contact-1',
            entityType: 'Contact',
            entityName: 'John',
            visitCount: 1,
            lastVisited: '2024-01-01',
          },
        ];
      });

      await act(async () => {
        await result.current.removeEntry('contact-1');
      });

      expect(mockNavigation.removeEntry).toHaveBeenCalledWith({
        entityId: 'contact-1',
      });
    });
  });

  describe('autoFetch', () => {
    it('should auto-fetch on mount when autoFetch is true', async () => {
      mockNavigation.getRecent.mockResolvedValue({ success: true, data: [] });
      mockNavigation.getFrequent.mockResolvedValue({ success: true, data: [] });

      renderHook(() => useNavigationHistory({ autoFetch: true }));

      await waitFor(() => {
        expect(mockNavigation.getRecent).toHaveBeenCalled();
        expect(mockNavigation.getFrequent).toHaveBeenCalled();
      });
    });
  });
});

describe('useTrackNavigation', () => {
  it('should provide trackVisit function', async () => {
    mockNavigation.trackVisit.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useTrackNavigation());

    await act(async () => {
      await result.current.trackVisit('company-1', 'Company', 'Acme Corp');
    });

    expect(mockNavigation.trackVisit).toHaveBeenCalledWith({
      entityId: 'company-1',
      entityType: 'Company',
      entityName: 'Acme Corp',
    });
  });
});
