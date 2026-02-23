// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCompaniesTableAnalytics } from '../hooks/useCompaniesTableAnalytics';

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    warn: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock usePostHogAnalytics - must use hoisted mocks for proper initialization
const { mockTrackEvent, mockTrackPageView } = vi.hoisted(() => ({
  mockTrackEvent: vi.fn(),
  mockTrackPageView: vi.fn(),
}));

vi.mock('../../../hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../hooks')>();
  return {
    ...actual,
    usePostHogAnalytics: () => ({
      trackEvent: mockTrackEvent,
      trackPageView: mockTrackPageView,
    }),
  };
});

describe('useCompaniesTableAnalytics', () => {
  const defaultProps = {
    companies: [
      { id: '1', name: 'Company A' },
      { id: '2', name: 'Company B' },
    ],
    currentPage: 1,
    itemsPerPage: 10,
    searchQuery: '',
    appliedFilters: {},
    sortField: 'name',
    sortDirection: 'asc' as const,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization and page view tracking', () => {
    it('should track page view on mount', () => {
      renderHook(() => useCompaniesTableAnalytics(defaultProps));

      expect(mockTrackPageView).toHaveBeenCalledWith('/companies', {
        companyCount: 2,
        currentPage: 1,
        itemsPerPage: 10,
        hasSearch: false,
        hasFilters: false,
        sortField: 'name',
        sortDirection: 'asc',
      });
    });

    it('should track page view with search query', () => {
      renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          searchQuery: 'test query',
        })
      );

      expect(mockTrackPageView).toHaveBeenCalledWith('/companies', {
        companyCount: 2,
        currentPage: 1,
        itemsPerPage: 10,
        hasSearch: true,
        hasFilters: false,
        sortField: 'name',
        sortDirection: 'asc',
      });
    });

    it('should track page view with filters', () => {
      renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          appliedFilters: { industry: 'Technology' },
        })
      );

      expect(mockTrackPageView).toHaveBeenCalledWith('/companies', {
        companyCount: 2,
        currentPage: 1,
        itemsPerPage: 10,
        hasSearch: false,
        hasFilters: true,
        sortField: 'name',
        sortDirection: 'asc',
      });
    });
  });

  describe('trackCompanyView', () => {
    it('should track company view with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyView('company-123');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_viewed', {
        companyId: 'company-123',
        source: 'companies_table',
        currentPage: 1,
        searchQuery: undefined,
        filtersApplied: false,
      });
    });

    it('should include search query when present', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          searchQuery: 'test',
        })
      );

      act(() => {
        result.current.trackCompanyView('company-123');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_viewed', {
        companyId: 'company-123',
        source: 'companies_table',
        currentPage: 1,
        searchQuery: 'test',
        filtersApplied: false,
      });
    });

    it('should indicate when filters are applied', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          appliedFilters: { status: 'active' },
        })
      );

      act(() => {
        result.current.trackCompanyView('company-123');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_viewed', {
        companyId: 'company-123',
        source: 'companies_table',
        currentPage: 1,
        searchQuery: undefined,
        filtersApplied: true,
      });
    });
  });

  describe('trackCompanyFieldEdit', () => {
    it('should track field edit with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyFieldEdit(
          'company-123',
          'name',
          'Old Name',
          'New Name'
        );
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_field_edited', {
        companyId: 'company-123',
        fieldName: 'name',
        oldValue: 'Old Name',
        newValue: 'New Name',
        source: 'inline_edit',
        hasChanged: true,
      });
    });

    it('should detect when value has not changed', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyFieldEdit(
          'company-123',
          'name',
          'Same Name',
          'Same Name'
        );
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_field_edited', {
        companyId: 'company-123',
        fieldName: 'name',
        oldValue: 'Same Name',
        newValue: 'Same Name',
        source: 'inline_edit',
        hasChanged: false,
      });
    });
  });

  describe('trackCompanyAction', () => {
    it('should track action with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyAction('delete', 'company-123');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_action', {
        action: 'delete',
        companyId: 'company-123',
        source: 'companies_table_dropdown',
      });
    });

    it('should include additional data when provided', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyAction('archive', 'company-123', {
          reason: 'inactive',
          daysInactive: 90,
        });
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_action', {
        action: 'archive',
        companyId: 'company-123',
        source: 'companies_table_dropdown',
        reason: 'inactive',
        daysInactive: 90,
      });
    });
  });

  describe('trackCompanySearch', () => {
    it('should track search with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanySearch('tech companies', 15);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_search_performed', {
        query: 'tech companies',
        resultsCount: 15,
        searchLength: 14,
        isEmpty: false,
      });
    });

    it('should handle empty search', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanySearch('', 50);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_search_performed', {
        query: '',
        resultsCount: 50,
        searchLength: 0,
        isEmpty: true,
      });
    });

    it('should handle whitespace-only search as empty', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanySearch('   ', 50);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_search_performed', {
        query: '   ',
        resultsCount: 50,
        searchLength: 3,
        isEmpty: true,
      });
    });
  });

  describe('trackCompanyFilter', () => {
    it('should track filter with string value', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyFilter('industry', 'Technology', 25);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_filtered', {
        filterType: 'industry',
        filterValue: 'Technology',
        resultsCount: 25,
        isMultiValue: false,
      });
    });

    it('should track filter with array value', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyFilter('status', ['active', 'pending'], 30);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_filtered', {
        filterType: 'status',
        filterValue: ['active', 'pending'],
        resultsCount: 30,
        isMultiValue: true,
      });
    });
  });

  describe('trackCompanySort', () => {
    it('should track sort ascending', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanySort('name', 'asc');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_sorted', {
        field: 'name',
        direction: 'asc',
        companyCount: 2,
      });
    });

    it('should track sort descending', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanySort('created_at', 'desc');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_sorted', {
        field: 'created_at',
        direction: 'desc',
        companyCount: 2,
      });
    });
  });

  describe('trackCompanyPagination', () => {
    it('should track pagination with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          companies: Array(50).fill({ id: 'test', name: 'Test' }),
        })
      );

      act(() => {
        result.current.trackCompanyPagination(3, 10);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_paginated', {
        page: 3,
        itemsPerPage: 10,
        totalCompanies: 50,
        totalPages: 5,
      });
    });

    it('should calculate total pages correctly with remainder', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          companies: Array(53).fill({ id: 'test', name: 'Test' }),
        })
      );

      act(() => {
        result.current.trackCompanyPagination(1, 10);
      });

      expect(mockTrackEvent).toHaveBeenCalledWith('company_paginated', {
        page: 1,
        itemsPerPage: 10,
        totalCompanies: 53,
        totalPages: 6,
      });
    });
  });

  describe('trackCompanyAIProcessing', () => {
    it('should track AI processing with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyAIProcessing('enrichment');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_started',
        {
          processingType: 'enrichment',
          source: 'companies_table',
          existingCompanyCount: 2,
        }
      );
    });

    it('should track different processing types', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackCompanyAIProcessing('deduplication');
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_ai_processing_started',
        {
          processingType: 'deduplication',
          source: 'companies_table',
          existingCompanyCount: 2,
        }
      );
    });
  });

  describe('trackSectorClustering', () => {
    it('should track sector clustering with correct properties', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      act(() => {
        result.current.trackSectorClustering();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_sector_clustering_started',
        {
          companyCount: 2,
          source: 'companies_overview',
        }
      );
    });

    it('should reflect current company count', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics({
          ...defaultProps,
          companies: Array(100).fill({ id: 'test', name: 'Test' }),
        })
      );

      act(() => {
        result.current.trackSectorClustering();
      });

      expect(mockTrackEvent).toHaveBeenCalledWith(
        'company_sector_clustering_started',
        {
          companyCount: 100,
          source: 'companies_overview',
        }
      );
    });
  });

  describe('returned functions stability', () => {
    it('should return all expected tracking functions', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      expect(result.current).toHaveProperty('trackCompanyView');
      expect(result.current).toHaveProperty('trackCompanyFieldEdit');
      expect(result.current).toHaveProperty('trackCompanyAction');
      expect(result.current).toHaveProperty('trackCompanySearch');
      expect(result.current).toHaveProperty('trackCompanyFilter');
      expect(result.current).toHaveProperty('trackCompanySort');
      expect(result.current).toHaveProperty('trackCompanyPagination');
      expect(result.current).toHaveProperty('trackCompanyAIProcessing');
      expect(result.current).toHaveProperty('trackSectorClustering');
    });

    it('should return functions that are callable', () => {
      const { result } = renderHook(() =>
        useCompaniesTableAnalytics(defaultProps)
      );

      expect(typeof result.current.trackCompanyView).toBe('function');
      expect(typeof result.current.trackCompanyFieldEdit).toBe('function');
      expect(typeof result.current.trackCompanyAction).toBe('function');
      expect(typeof result.current.trackCompanySearch).toBe('function');
      expect(typeof result.current.trackCompanyFilter).toBe('function');
      expect(typeof result.current.trackCompanySort).toBe('function');
      expect(typeof result.current.trackCompanyPagination).toBe('function');
      expect(typeof result.current.trackCompanyAIProcessing).toBe('function');
      expect(typeof result.current.trackSectorClustering).toBe('function');
    });
  });
});
