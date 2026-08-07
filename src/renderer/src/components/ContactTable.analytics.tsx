// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function */
import { useCallback, useEffect } from 'react';
import { Contact } from '../types/contacts';
import { logger } from '../utils/logger';
import { analyticsService } from '../services/AnalyticsService';

interface ContactTableAnalyticsProps {
  contacts: Contact[];
  currentPage: number;
  itemsPerPage: number;
  searchQuery: string;
  appliedFilters: Record<string, any>;
  sortField: string;
  sortDirection: 'asc' | 'desc';
}

export const useContactTableAnalytics = ({
  contacts,
  currentPage,
  itemsPerPage,
  searchQuery,
  appliedFilters,
  sortField,
  sortDirection,
}: ContactTableAnalyticsProps) => {
  const contactCount = contacts?.length || 0;

  // Track page view when component mounts
  useEffect(() => {
    logger.debug('[ContactTable Analytics] Tracking page view', {
      contactCount,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });

    analyticsService.trackPageView('/contacts', {
      contactCount: contactCount,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });
  }, [
    contactCount,
    currentPage,
    itemsPerPage,
    searchQuery,
    appliedFilters,
    sortField,
    sortDirection,
  ]);

  // Track contact view
  const trackContactView = useCallback(
    (contactId: string) => {
      logger.debug('[ContactTable Analytics] Tracking contact view', {
        contactId,
        source: 'contact_table',
        currentPage,
        searchQuery: searchQuery || undefined,
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });

      analyticsService.trackEvent('contact_viewed', {
        source: 'contact_table',
        currentPage,
        hasSearchQuery: Boolean(searchQuery),
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });
    },
    [currentPage, searchQuery, appliedFilters]
  );

  // Track contact field edit
  const trackContactFieldEdit = useCallback(
    (
      contactId: string,
      fieldName: string,
      oldValue: string,
      newValue: string
    ) => {
      logger.debug('[ContactTable Analytics] Tracking contact field edit', {
        contactId,
        fieldName,
        oldValue,
        newValue,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });

      // Field VALUES are contact data and must never reach telemetry — only
      // the structural fact that a field changed is reported.
      analyticsService.trackEvent('contact_field_edited', {
        fieldName,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });
    },
    []
  );

  // Track contact actions
  const trackContactAction = useCallback(
    (
      action: string,
      contactId: string,
      additionalData?: Record<string, any>
    ) => {
      analyticsService.trackEvent('contact_action', {
        action,
        contactId,
        source: 'contact_table_dropdown',
        ...additionalData,
      });
    },
    []
  );

  // Track search activity
  const trackContactSearch = useCallback(
    (query: string, resultsCount: number) => {
      logger.debug('[ContactTable Analytics] Tracking contact search', {
        query,
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });

      // The query text itself is user data (usually a person's name).
      analyticsService.trackEvent('contact_search_performed', {
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });
    },
    []
  );

  // Track filter application
  const trackContactFilter = useCallback(
    (
      filterType: string,
      filterValue: string | string[],
      resultsCount: number
    ) => {
      analyticsService.trackEvent('contact_filtered', {
        filterType,
        resultsCount,
        isMultiValue: Array.isArray(filterValue),
      });
    },
    []
  );

  // Track sorting
  const trackContactSort = useCallback(
    (field: string, direction: 'asc' | 'desc') => {
      analyticsService.trackEvent('contact_sorted', {
        field,
        direction,
        contactCount,
      });
    },
    [contactCount]
  );

  // Track pagination
  const trackContactPagination = useCallback(
    (page: number, itemsPerPage: number) => {
      analyticsService.trackEvent('contact_paginated', {
        page,
        itemsPerPage,
        totalContacts: contactCount,
        totalPages: Math.ceil(contactCount / itemsPerPage),
      });
    },
    [contactCount]
  );

  // Track AI enhancement request
  const trackContactEnhancement = useCallback((contactId: string) => {
    analyticsService.trackEvent('contact_enhancement_requested', {
      contactId,
      source: 'contact_table',
      hasExistingData: true,
    });
  }, []);

  return {
    trackContactView,
    trackContactFieldEdit,
    trackContactAction,
    trackContactSearch,
    trackContactFilter,
    trackContactSort,
    trackContactPagination,
    trackContactEnhancement,
  };
};
