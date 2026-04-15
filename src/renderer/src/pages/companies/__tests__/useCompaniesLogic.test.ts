// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Comprehensive tests for useCompaniesLogic hook
 * Tests business logic for Companies page including AI processing,
 * analytics tracking, and data operations
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCompaniesLogic } from '../useCompaniesLogic';
import type { Company } from '../../../types/entities';

// Mock Zustand store
vi.mock('../../../stores/uiStore', () => {
  const mockSetPaginationFor = vi.fn();
  let paginationState = { pageIndex: 0, pageSize: 20, sort: null };
  return {
    useUIStore: (selector: any) => {
      const state = {
        paginationState: {
          contacts: { pageIndex: 0, pageSize: 20, sort: null },
          companies: paginationState,
        },
        setPaginationFor: mockSetPaginationFor,
      };
      return selector(state);
    },
    __mockSetPaginationFor: mockSetPaginationFor,
  };
});

// Mock logger first (separate file)
vi.mock('../../../utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

// Hoisted mock functions for use in vi.mock
const { mockUseCompanies, mockTrackEvent } = vi.hoisted(() => ({
  mockUseCompanies: vi.fn(),
  mockTrackEvent: vi.fn(),
}));

// Mock the barrel export (../../hooks in useCompaniesLogic.ts)
vi.mock('../../../hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../hooks')>();
  return {
    ...actual,
    useCompanies: mockUseCompanies,
  };
});

// Mock analyticsService — useCompaniesLogic now uses it directly
vi.mock('../../../services/AnalyticsService', () => ({
  analyticsService: {
    trackEvent: mockTrackEvent,
    trackPageView: vi.fn(),
    trackClick: vi.fn(),
    trackFormSubmit: vi.fn(),
    trackFeatureUsed: vi.fn(),
    trackSearch: vi.fn(),
    trackError: vi.fn(),
    flush: vi.fn(),
    getStatus: vi.fn(),
  },
}));

// Import mocked modules
import { useCompanies } from '../../../hooks';
import { logger } from '../../../utils/logger';

describe('useCompaniesLogic', () => {
  // Mock functions
  const mockRefetch = vi.fn();
  const mockInvoke = vi.fn();

  // Test data
  const mockCompanies: Company[] = [
    {
      id: 'company-1',
      name: 'Acme Corp',
      industry: 'Technology',
      website: 'https://acme.com',
      location: 'San Francisco, CA',
      employees: 100,
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
    },
    {
      id: 'company-2',
      name: 'TechStart Inc',
      industry: 'Software',
      website: 'https://techstart.com',
      location: 'Austin, TX',
      employees: 50,
      createdAt: '2024-01-02T00:00:00Z',
      updatedAt: '2024-01-02T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default mock implementations using hoisted mocks
    mockUseCompanies.mockReturnValue({
      data: mockCompanies,
      loading: false,
      error: null,
      refetch: mockRefetch,
    });

    // Setup window.kg mock - extend existing window.kg with our mock
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'kg', {
        value: {
          invoke: mockInvoke,
          on: vi.fn().mockReturnValue(() => {}), // Return unsubscribe function
          off: vi.fn(),
          isServicesReady: vi.fn().mockResolvedValue(true),
        },
        writable: true,
        configurable: true,
      });
    }
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Initial state', () => {
    it('should return companies from useCompanies hook', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.companies).toEqual(mockCompanies);
      expect(result.current.companies).toHaveLength(2);
      expect(result.current.companies[0].name).toBe('Acme Corp');
      expect(result.current.companies[1].name).toBe('TechStart Inc');
    });

    it('should return empty array when no companies exist', () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.companies).toEqual([]);
      expect(result.current.companies).toHaveLength(0);
    });

    it('should default to empty array when data is undefined', () => {
      mockUseCompanies.mockReturnValue({
        data: undefined,
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.companies).toEqual([]);
    });

    it('should not be processing AI initially', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should expose refetch function', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.refetch).toBeDefined();
      expect(typeof result.current.refetch).toBe('function');
    });

    it('should expose handleAIRefresh function', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.handleAIRefresh).toBeDefined();
      expect(typeof result.current.handleAIRefresh).toBe('function');
    });
  });

  describe('Loading state handling', () => {
    it('should reflect loading state from useCompanies', () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: true,
        error: null,
        refetch: mockRefetch,
      });

      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.loading).toBe(true);
    });

    it('should transition from loading to loaded', () => {
      const { result, rerender } = renderHook(() => useCompaniesLogic());

      // Initially not loading
      expect(result.current.loading).toBe(false);

      // Simulate loading state
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: true,
        error: null,
        refetch: mockRefetch,
      });

      rerender();

      expect(result.current.loading).toBe(true);

      // Simulate loaded state
      mockUseCompanies.mockReturnValue({
        data: mockCompanies,
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      rerender();

      expect(result.current.loading).toBe(false);
      expect(result.current.companies).toEqual(mockCompanies);
    });
  });

  describe('Error state handling', () => {
    it('should reflect error state from useCompanies', () => {
      const errorMessage = 'Failed to fetch companies';
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: errorMessage,
        refetch: mockRefetch,
      });

      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.error).toBe(errorMessage);
    });

    it('should handle null error state', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(result.current.error).toBeNull();
    });

    it('should update error state dynamically', () => {
      const { result, rerender } = renderHook(() => useCompaniesLogic());

      // Initially no error
      expect(result.current.error).toBeNull();

      // Simulate error
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: 'Network error',
        refetch: mockRefetch,
      });

      rerender();

      expect(result.current.error).toBe('Network error');

      // Error cleared
      mockUseCompanies.mockReturnValue({
        data: mockCompanies,
        loading: false,
        error: null,
        refetch: mockRefetch,
      });

      rerender();

      expect(result.current.error).toBeNull();
    });
  });

  describe('handleAIRefresh - successful flow', () => {
    it('should successfully process AI company extraction', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 10,
          companiesCreated: 3,
          employmentsCreated: 7,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);
      mockRefetch.mockResolvedValue(undefined);

      const { result } = renderHook(() => useCompaniesLogic());

      // Execute AI refresh
      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify IPC call (IPC client proxy passes empty object for zero-arg calls)
      expect(mockInvoke).toHaveBeenCalledWith('company:processAllContacts', {});
      expect(mockInvoke).toHaveBeenCalledTimes(1);

      // Verify refetch was called
      expect(mockRefetch).toHaveBeenCalledTimes(1);

      // Verify processing state returned to false
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should set isProcessingAI to true during processing', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      // Create a delayed promise to simulate processing time
      const delay = (ms: number) =>
        new Promise((resolve) => setTimeout(resolve, ms));

      mockInvoke.mockImplementation(async () => {
        await delay(10); // Small delay to verify state change
        return mockResult;
      });

      const { result } = renderHook(() => useCompaniesLogic());

      // Initially not processing
      expect(result.current.isProcessingAI).toBe(false);

      // Start AI refresh (don't await yet)
      let refreshPromise: Promise<void>;
      act(() => {
        refreshPromise = result.current.handleAIRefresh();
      });

      // Immediately after starting, should be processing
      expect(result.current.isProcessingAI).toBe(true);

      // Wait for processing to complete
      await act(async () => {
        await refreshPromise;
      });

      // After completion, should not be processing
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should log debug messages on successful processing', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 10,
          companiesCreated: 3,
          employmentsCreated: 7,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify logging
      expect(logger.debug).toHaveBeenCalledWith(
        'Starting AI company processing from contacts'
      );

      expect(logger.debug).toHaveBeenCalledWith('AI Processing completed', {
        processed: 10,
        companiesCreated: 3,
        employmentsCreated: 7,
      });
    });

    it('should log success message when companies are created', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 10,
          companiesCreated: 3,
          employmentsCreated: 7,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(logger.debug).toHaveBeenCalledWith('AI processing results', {
        message:
          'AI processed 10 contacts, created 3 companies and 7 employment records',
      });
    });

    it('should not log success message when no companies created', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 0,
          employmentsCreated: 0,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify the specific success message was not logged
      expect(logger.debug).not.toHaveBeenCalledWith(
        'AI processing results',
        expect.any(Object)
      );
    });
  });

  describe('handleAIRefresh - error handling', () => {
    it('should handle IPC errors gracefully', async () => {
      const errorMessage = 'AI service unavailable';
      mockInvoke.mockRejectedValue(new Error(errorMessage));

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify error was logged
      expect(logger.error).toHaveBeenCalledWith(
        'AI company processing error:',
        expect.any(Error)
      );

      // Verify processing state returned to false
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should handle failed result from IPC', async () => {
      const mockResult = {
        success: false,
        error: 'Processing failed',
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify error was logged
      expect(logger.error).toHaveBeenCalledWith(
        'AI company processing error:',
        expect.any(Error)
      );

      // Verify processing state returned to false
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should handle missing error message in failed result', async () => {
      const mockResult = {
        success: false,
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Should still log error with default message
      expect(logger.error).toHaveBeenCalledWith(
        'AI company processing error:',
        expect.any(Error)
      );
    });

    it('should handle non-Error exceptions', async () => {
      const errorMessage = 'String error message';
      mockInvoke.mockRejectedValue(errorMessage);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // IPC client proxy catches the rejection and returns ServiceResult with error.
      // The hook then throws new Error(result.error), so logger receives an Error object.
      expect(logger.error).toHaveBeenCalledWith(
        'AI company processing error:',
        expect.any(Error)
      );

      // Verify processing state returned to false
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should ensure isProcessingAI is false after error', async () => {
      mockInvoke.mockRejectedValue(new Error('Test error'));

      const { result } = renderHook(() => useCompaniesLogic());

      // Start processing
      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify state returned to false despite error
      expect(result.current.isProcessingAI).toBe(false);
    });
  });

  describe('Analytics tracking on AI refresh', () => {
    it('should track feature usage when AI processing starts', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('feature_used', {
        feature: 'ai_company_processing',
      });
    });

    it('should track start event with correct properties', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_started',
        {
          source: 'companies_overview',
          processingType: 'extract_from_contacts',
        }
      );
    });

    it('should track completion event on success', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 10,
          companiesCreated: 3,
          employmentsCreated: 7,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_completed',
        {
          source: 'companies_overview',
          processed: 10,
          companiesCreated: 3,
          employmentsCreated: 7,
          success: true,
        }
      );
    });

    it('should track failure event on error', async () => {
      const errorMessage = 'AI processing failed';
      mockInvoke.mockRejectedValue(new Error(errorMessage));

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_failed',
        {
          source: 'companies_overview',
          error: errorMessage,
          success: false,
        }
      );
    });

    it('should track failure with error message from non-Error', async () => {
      const errorMessage = 'String error';
      mockInvoke.mockRejectedValue(errorMessage);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_failed',
        {
          source: 'companies_overview',
          error: 'String error',
          success: false,
        }
      );
    });

    it('should track all events in correct order', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Verify order of calls via analyticsService.trackEvent
      const trackCalls = mockTrackEvent.mock.calls;
      expect(trackCalls[0][0]).toBe('feature_used');
      expect(trackCalls[1][0]).toBe('company_ai_processing_started');
      expect(trackCalls[2][0]).toBe('company_ai_processing_completed');
    });
  });

  describe('refetch function passthrough', () => {
    it('should call refetch from useCompanies', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      result.current.refetch();

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('should maintain same refetch function reference', () => {
      const { result, rerender } = renderHook(() => useCompaniesLogic());

      const firstRefetch = result.current.refetch;

      rerender();

      const secondRefetch = result.current.refetch;

      expect(firstRefetch).toBe(secondRefetch);
    });

    it('should be callable multiple times', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      result.current.refetch();
      result.current.refetch();
      result.current.refetch();

      expect(mockRefetch).toHaveBeenCalledTimes(3);
    });
  });

  describe('Hook stability and memoization', () => {
    it('should maintain stable handleAIRefresh function reference', () => {
      const { result, rerender } = renderHook(() => useCompaniesLogic());

      const firstHandler = result.current.handleAIRefresh;

      rerender();

      const secondHandler = result.current.handleAIRefresh;

      expect(firstHandler).toBe(secondHandler);
    });

    it('should update handleAIRefresh when dependencies change', () => {
      const { result, rerender } = renderHook(() => useCompaniesLogic());

      const firstHandler = result.current.handleAIRefresh;

      // Change a dependency (refetch function)
      const newMockRefetch = vi.fn();
      mockUseCompanies.mockReturnValue({
        data: mockCompanies,
        loading: false,
        error: null,
        refetch: newMockRefetch,
      });

      rerender();

      const secondHandler = result.current.handleAIRefresh;

      // Handler should be different due to dependency change
      expect(firstHandler).not.toBe(secondHandler);
    });
  });

  describe('Type safety and interface compliance', () => {
    it('should return all required interface properties', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      // Verify all properties exist
      expect(result.current).toHaveProperty('companies');
      expect(result.current).toHaveProperty('loading');
      expect(result.current).toHaveProperty('error');
      expect(result.current).toHaveProperty('isProcessingAI');
      expect(result.current).toHaveProperty('handleAIRefresh');
      expect(result.current).toHaveProperty('refetch');
    });

    it('should return correct types for all properties', () => {
      const { result } = renderHook(() => useCompaniesLogic());

      expect(Array.isArray(result.current.companies)).toBe(true);
      expect(typeof result.current.loading).toBe('boolean');
      expect(
        result.current.error === null ||
          typeof result.current.error === 'string'
      ).toBe(true);
      expect(typeof result.current.isProcessingAI).toBe('boolean');
      expect(typeof result.current.handleAIRefresh).toBe('function');
      expect(typeof result.current.refetch).toBe('function');
    });
  });

  describe('Edge cases', () => {
    it('should handle concurrent AI refresh calls', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      // Start two AI refresh operations concurrently
      await act(async () => {
        await Promise.all([
          result.current.handleAIRefresh(),
          result.current.handleAIRefresh(),
        ]);
      });

      // Both should complete (1 invoke call per handleAIRefresh for company:processAllContacts × 2 = 2)
      expect(mockInvoke).toHaveBeenCalledTimes(2);
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should handle refetch failure gracefully', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 5,
          companiesCreated: 2,
          employmentsCreated: 3,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);
      mockRefetch.mockRejectedValue(new Error('Refetch failed'));

      const { result } = renderHook(() => useCompaniesLogic());

      // Should not throw
      await act(async () => {
        await expect(result.current.handleAIRefresh()).resolves.not.toThrow();
      });

      // Processing should still complete
      expect(result.current.isProcessingAI).toBe(false);
    });

    it('should handle zero results from AI processing', async () => {
      const mockResult = {
        success: true,
        data: {
          processed: 0,
          companiesCreated: 0,
          employmentsCreated: 0,
        },
      };

      mockInvoke.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useCompaniesLogic());

      await act(async () => {
        await result.current.handleAIRefresh();
      });

      // Should complete successfully (analytics goes through analyticsService)
      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_completed',
        {
          source: 'companies_overview',
          processed: 0,
          companiesCreated: 0,
          employmentsCreated: 0,
          success: true,
        }
      );
    });
  });
});
