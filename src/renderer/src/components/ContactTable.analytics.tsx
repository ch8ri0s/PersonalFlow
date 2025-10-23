/* eslint-disable max-lines-per-function */
import { useCallback, useEffect } from 'react';
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics';
import { Contact } from '../types/contacts';
import { logger } from '../utils/logger';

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
  const { trackEvent, trackPageView } = usePostHogAnalytics();

  // Track page view when component mounts
  useEffect(() => {
    logger.debug('[ContactTable Analytics] Tracking page view', {
      contactCount: contacts?.length || 0,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });

    trackPageView('/contacts', {
      contactCount: contacts?.length || 0,
      currentPage,
      itemsPerPage,
      hasSearch: !!searchQuery,
      hasFilters: Object.keys(appliedFilters).length > 0,
      sortField,
      sortDirection,
    });
  }, [
    trackPageView,
    contacts?.length || 0,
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

      trackEvent('contact_viewed', {
        contactId,
        source: 'contact_table',
        currentPage,
        searchQuery: searchQuery || undefined,
        filtersApplied: Object.keys(appliedFilters).length > 0,
      });
    },
    [trackEvent, currentPage, searchQuery, appliedFilters]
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

      trackEvent('contact_field_edited', {
        contactId,
        fieldName,
        oldValue,
        newValue,
        source: 'inline_edit',
        hasChanged: oldValue !== newValue,
      });
    },
    [trackEvent]
  );

  // Track contact actions
  const trackContactAction = useCallback(
    (
      action: string,
      contactId: string,
      additionalData?: Record<string, any>
    ) => {
      trackEvent('contact_action', {
        action,
        contactId,
        source: 'contact_table_dropdown',
        ...additionalData,
      });
    },
    [trackEvent]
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

      trackEvent('contact_search_performed', {
        query,
        resultsCount,
        searchLength: query.length,
        isEmpty: query.trim().length === 0,
      });
    },
    [trackEvent]
  );

  // Track filter application
  const trackContactFilter = useCallback(
    (
      filterType: string,
      filterValue: string | string[],
      resultsCount: number
    ) => {
      trackEvent('contact_filtered', {
        filterType,
        filterValue,
        resultsCount,
        isMultiValue: Array.isArray(filterValue),
      });
    },
    [trackEvent]
  );

  // Track sorting
  const trackContactSort = useCallback(
    (field: string, direction: 'asc' | 'desc') => {
      trackEvent('contact_sorted', {
        field,
        direction,
        contactCount: contacts?.length || 0,
      });
    },
    [trackEvent, contacts?.length || 0]
  );

  // Track pagination
  const trackContactPagination = useCallback(
    (page: number, itemsPerPage: number) => {
      trackEvent('contact_paginated', {
        page,
        itemsPerPage,
        totalContacts: contacts?.length || 0,
        totalPages: Math.ceil(contacts?.length || 0 / itemsPerPage),
      });
    },
    [trackEvent, contacts?.length || 0]
  );

  // Track AI enhancement request
  const trackContactEnhancement = useCallback(
    (contactId: string) => {
      trackEvent('contact_enhancement_started', {
        contactId,
        source: 'contact_table',
        hasExistingData: true, // Could be computed based on contact data
      });
    },
    [trackEvent]
  );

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

// Example usage in ContactTable component:
/*
const ContactTable: React.FC<ContactTableProps> = ({ contacts, ...props }) => {
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage: props.currentPage,
    itemsPerPage: props.itemsPerPage,
    searchQuery: props.searchQuery,
    appliedFilters: props.appliedFilters,
    sortField: props.sortField,
    sortDirection: props.sortDirection
  })

  const handleContactClick = (contactId: string) => {
    analytics.trackContactView(contactId)
    // Navigate to contact...
  }

  const handleFieldEdit = (contactId: string, field: string, oldValue: string, newValue: string) => {
    analytics.trackContactFieldEdit(contactId, field, oldValue, newValue)
    // Update contact...
  }

  const handleEnhanceContact = (contactId: string) => {
    analytics.trackContactEnhancement(contactId)
    // Start enhancement...
  }

  // ... rest of component
}
*/
