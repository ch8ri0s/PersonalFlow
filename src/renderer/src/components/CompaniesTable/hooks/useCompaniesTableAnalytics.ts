// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function */
import { useCallback, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { analyticsService } from '../../../services/AnalyticsService';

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

    analyticsService.trackPageView('/companies', {
      companyCount: companies.length,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });
  }, [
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

      analyticsService.trackEvent('company_viewed', {
        source: 'companies_table',
        currentPage,
        hasSearchQuery: Boolean(searchQuery),
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });
    },
    [currentPage, searchQuery, appliedFilters]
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

      // Field VALUES are company/contact data — only the fact of a change goes out.
      analyticsService.trackEvent('company_field_edited', {
        fieldName,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });
    },
    []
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

      analyticsService.trackEvent('company_action', {
        action,
        companyId,
        source: 'companies_table_dropdown',
        ...additionalData,
      });
    },
    []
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

      // The query text itself is user data — only its shape is reported.
      analyticsService.trackEvent('company_search_performed', {
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });
    },
    []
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

      analyticsService.trackEvent('company_filtered', {
        filterType,
        resultsCount,
        isMultiValue: Array.isArray(filterValue),
      });
    },
    []
  );

  // Track sorting
  const trackCompanySort = useCallback(
    (field: string, direction: 'asc' | 'desc') => {
      logger.debug('[CompaniesTable Analytics] Tracking company sort', {
        field,
        direction,
        companyCount: companies.length,
      });

      analyticsService.trackEvent('company_sorted', {
        field,
        direction,
        companyCount: companies.length,
      });
    },
    [companies.length]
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

      analyticsService.trackEvent('company_paginated', {
        page,
        itemsPerPage,
        totalCompanies: companies.length,
        totalPages: Math.ceil(companies.length / itemsPerPage),
      });
    },
    [companies.length]
  );

  // Track AI processing request
  const trackCompanyAIProcessing = useCallback(
    (processingType: string) => {
      logger.debug('[CompaniesTable Analytics] Tracking AI processing', {
        processingType,
        source: 'companies_table',
        existingCompanyCount: companies.length,
      });

      analyticsService.trackEvent('company_ai_processing_started', {
        processingType,
        source: 'companies_table',
        existingCompanyCount: companies.length,
      });
    },
    [companies.length]
  );

  // Track sector clustering
  const trackSectorClustering = useCallback(() => {
    logger.debug('[CompaniesTable Analytics] Tracking sector clustering', {
      companyCount: companies.length,
      source: 'companies_overview',
    });

    analyticsService.trackEvent('company_sector_clustering_started', {
      companyCount: companies.length,
      source: 'companies_overview',
    });
  }, [companies.length]);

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
