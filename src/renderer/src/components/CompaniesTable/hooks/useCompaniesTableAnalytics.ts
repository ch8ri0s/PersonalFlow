// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function */
import { useCallback, useEffect } from 'react';
import { usePostHogAnalytics } from '../../../hooks';
import { logger } from '../../../utils/logger';

interface CompaniesTableAnalyticsProps {
  companies: any[];
  currentPage: number;
  itemsPerPage: number;
  searchQuery: string;
  appliedFilters: Record<string, any>;
  sortField: string;
  sortDirection: 'asc' | 'desc';
}

export const useCompaniesTableAnalytics = ({
  companies,
  currentPage,
  itemsPerPage,
  searchQuery,
  appliedFilters,
  sortField,
  sortDirection,
}: CompaniesTableAnalyticsProps) => {
  const { trackEvent, trackPageView } = usePostHogAnalytics();

  // Track page view when component mounts
  useEffect(() => {
    logger.debug('[CompaniesTable Analytics] Tracking page view', {
      companyCount: companies.length,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });

    trackPageView('/companies', {
      companyCount: companies.length,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });
  }, [
    trackPageView,
    companies.length,
    currentPage,
    itemsPerPage,
    searchQuery,
    appliedFilters,
    sortField,
    sortDirection,
  ]);

  // Track company view
  const trackCompanyView = useCallback(
    (companyId: string) => {
      logger.debug('[CompaniesTable Analytics] Tracking company view', {
        companyId,
        source: 'companies_table',
        currentPage,
        searchQuery: searchQuery || undefined,
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });

      trackEvent('company_viewed', {
        companyId,
        source: 'companies_table',
        currentPage,
        searchQuery: searchQuery || undefined,
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });
    },
    [trackEvent, currentPage, searchQuery, appliedFilters]
  );

  // Track company field edit
  const trackCompanyFieldEdit = useCallback(
    (
      companyId: string,
      fieldName: string,
      oldValue: string,
      newValue: string
    ) => {
      logger.debug('[CompaniesTable Analytics] Tracking company field edit', {
        companyId,
        fieldName,
        oldValue,
        newValue,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });

      trackEvent('company_field_edited', {
        companyId,
        fieldName,
        oldValue,
        newValue,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });
    },
    [trackEvent]
  );

  // Track company actions
  const trackCompanyAction = useCallback(
    (
      action: string,
      companyId: string,
      additionalData?: Record<string, any>
    ) => {
      logger.debug('[CompaniesTable Analytics] Tracking company action', {
        action,
        companyId,
        source: 'companies_table_dropdown',
        ...additionalData,
      });

      trackEvent('company_action', {
        action,
        companyId,
        source: 'companies_table_dropdown',
        ...additionalData,
      });
    },
    [trackEvent]
  );

  // Track search activity
  const trackCompanySearch = useCallback(
    (query: string, resultsCount: number) => {
      logger.debug('[CompaniesTable Analytics] Tracking company search', {
        query,
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });

      trackEvent('company_search_performed', {
        query,
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });
    },
    [trackEvent]
  );

  // Track filter application
  const trackCompanyFilter = useCallback(
    (
      filterType: string,
      filterValue: string | string[],
      resultsCount: number
    ) => {
      logger.debug('[CompaniesTable Analytics] Tracking company filter', {
        filterType,
        filterValue,
        resultsCount,
        isMultiValue: Array.isArray(filterValue),
      });

      trackEvent('company_filtered', {
        filterType,
        filterValue,
        resultsCount,
        isMultiValue: Array.isArray(filterValue),
      });
    },
    [trackEvent]
  );

  // Track sorting
  const trackCompanySort = useCallback(
    (field: string, direction: 'asc' | 'desc') => {
      logger.debug('[CompaniesTable Analytics] Tracking company sort', {
        field,
        direction,
        companyCount: companies.length,
      });

      trackEvent('company_sorted', {
        field,
        direction,
        companyCount: companies.length,
      });
    },
    [trackEvent, companies.length]
  );

  // Track pagination
  const trackCompanyPagination = useCallback(
    (page: number, itemsPerPage: number) => {
      logger.debug('[CompaniesTable Analytics] Tracking company pagination', {
        page,
        itemsPerPage,
        totalCompanies: companies.length,
        totalPages: Math.ceil(companies.length / itemsPerPage),
      });

      trackEvent('company_paginated', {
        page,
        itemsPerPage,
        totalCompanies: companies.length,
        totalPages: Math.ceil(companies.length / itemsPerPage),
      });
    },
    [trackEvent, companies.length]
  );

  // Track AI processing request
  const trackCompanyAIProcessing = useCallback(
    (processingType: string) => {
      logger.debug('[CompaniesTable Analytics] Tracking AI processing', {
        processingType,
        source: 'companies_table',
        existingCompanyCount: companies.length,
      });

      trackEvent('company_ai_processing_started', {
        processingType,
        source: 'companies_table',
        existingCompanyCount: companies.length,
      });
    },
    [trackEvent, companies.length]
  );

  // Track sector clustering
  const trackSectorClustering = useCallback(() => {
    logger.debug('[CompaniesTable Analytics] Tracking sector clustering', {
      companyCount: companies.length,
      source: 'companies_overview',
    });

    trackEvent('company_sector_clustering_started', {
      companyCount: companies.length,
      source: 'companies_overview',
    });
  }, [trackEvent, companies.length]);

  return {
    trackCompanyView,
    trackCompanyFieldEdit,
    trackCompanyAction,
    trackCompanySearch,
    trackCompanyFilter,
    trackCompanySort,
    trackCompanyPagination,
    trackCompanyAIProcessing,
    trackSectorClustering,
  };
};

// Example usage in CompaniesTable component:
/*
const CompaniesTable: React.FC<CompaniesTableProps> = ({ companies, ...props }) => {
  const analytics = useCompaniesTableAnalytics({
    companies,
    currentPage: props.currentPage,
    itemsPerPage: props.itemsPerPage,
    searchQuery: props.searchQuery,
    appliedFilters: props.appliedFilters,
    sortField: props.sortField,
    sortDirection: props.sortDirection
  })

  const handleCompanyClick = (companyId: string) => {
    analytics.trackCompanyView(companyId)
    // Navigate to company...
  }

  const handleFieldEdit = (companyId: string, field: string, oldValue: string, newValue: string) => {
    analytics.trackCompanyFieldEdit(companyId, field, oldValue, newValue)
    // Update company...
  }

  const handleSectorClustering = () => {
    analytics.trackSectorClustering()
    // Start clustering...
  }

  // ... rest of component
}
*/
