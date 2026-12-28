// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactsLogic - Business logic hook for Contacts page
 * Manages contact state, CRUD operations, and modal handling
 */

import { useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Contact } from '../../types';
import { useContacts, useAnalytics } from '../../hooks';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import { useContactsCRUD } from './useContactsCRUD';
import { parseNameFromSearch } from '../../utils/nameParser';
import { useUIStore } from '../../stores/uiStore';

/** Entity types the contacts table searches (stable reference). */
const CONTACT_ONLY: readonly string[] = ['Contact'];

export interface UseContactsLogicReturn {
  // Data
  contacts: Contact[];
  loading: boolean;
  error: any;
  submitting: boolean;
  localError: string | null;

  // Server-side pagination
  totalContacts: number;
  pagination: { pageIndex: number; pageSize: number };
  setPagination: (pagination: { pageIndex: number; pageSize: number }) => void;

  // Company filter
  companyFilter: string | null;
  handleCompanyFilterChange: (companyId: string | null) => void;

  // Story 55.3: "unverified 6+ months" staleness filter
  verificationStale: boolean;
  toggleVerificationStale: () => void;

  // Story 95.3: "People I know" filter (contacts marked "I know them")
  knownPersonally: boolean;
  toggleKnownPersonally: () => void;

  // Text search (Story 3.1)
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: ContactSearchResult[];
  isSearching: boolean;
  hasSearched: boolean;
  /** More contacts match than the capped list shows (Story 90.3). */
  searchHasMore: boolean;
  searchError: string | null;
  clearSearch: () => void;
  /** Re-run the active text search (after a merge or bulk delete). */
  refreshSearch: () => void;

  // Modal state
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;
  /** Initial data for contact creation (from search-to-create flow) */
  initialContactData: Partial<Contact> | undefined;

  // Handlers
  handleAddContact: () => void;
  handleEditContact: (contact: Contact) => void;
  handleDeleteContact: (contactId: string) => Promise<void>;
  handleCloseModals: () => void;
  handleExport: () => void;
  showExportDialog: boolean;
  setShowExportDialog: (open: boolean) => void;
  refetch: () => void;
  /** Handler for creating contact from search term (empty state) */
  handleCreateFromSearch: (searchTerm: string) => void;
}

export function useContactsLogic(): UseContactsLogicReturn {
  const [searchParams, setSearchParams] = useSearchParams();
  const companyFilter = searchParams.get('company');

  // Server-side pagination state from Zustand store (persists across route changes)
  const paginationState = useUIStore((state) => state.paginationState.contacts);
  const setPaginationFor = useUIStore((state) => state.setPaginationFor);

  const pagination = paginationState;
  const setPagination = useCallback(
    (newState: { pageIndex: number; pageSize: number }) => {
      setPaginationFor('contacts', {
        ...newState,
        sort: paginationState.sort,
      });
    },
    [setPaginationFor, paginationState.sort]
  );

  // Story 55.3: "unverified 6+ months" filter is URL-driven (`?stale=1`) so the
  // dashboard tile can deep-link to the pre-filtered list and the toggle stays
  // shareable/bookmarkable.
  const verificationStale = searchParams.get('stale') === '1';
  // Story 95.3: "People I know" filter, URL-driven like `stale` (`?known=1`).
  const knownPersonally = searchParams.get('known') === '1';

  // Build backend filters (company filter + verification staleness). The
  // getByType handler explicitly reads `verification_stale` from filters.
  const filters = useMemo(() => {
    const built: Record<string, unknown> = {};
    if (companyFilter) built.company_id = companyFilter;
    if (verificationStale) built.verification_stale = true;
    if (knownPersonally) built.known_personally = true;
    return Object.keys(built).length > 0 ? built : undefined;
  }, [companyFilter, verificationStale, knownPersonally]);

  // Stable sort array — avoids recreating array on every render which would
  // trigger useUnifiedData to refetch even when sort hasn't changed
  const sort = useMemo(
    () => (paginationState.sort ? [paginationState.sort] : undefined),
    [paginationState.sort]
  );

  // Fetch contacts with server-side pagination
  const {
    data: rawContacts,
    loading,
    error,
    refetch,
    clearCache,
    meta,
  } = useContacts(filters, undefined, {
    limit: pagination.pageSize,
    offset: pagination.pageIndex * pagination.pageSize,
    sort,
  });
  const contacts = rawContacts ?? [];
  const totalContacts = meta?.total ?? contacts.length;

  const { trackFeatureUsage } = useAnalytics();

  // Text search (Story 3.1)
  const {
    results: searchResults,
    isSearching,
    searchQuery,
    setSearchQuery,
    error: searchError,
    hasSearched,
    clearSearch,
    hasMore: searchHasMore,
    refresh: refreshSearch,
  } = useContactTextSearch({
    debounceMs: 100,
    limit: 50,
    // The table lists contacts only, so the cap and the "more results" hint
    // count contacts (Story 90.3).
    entityTypes: CONTACT_ONLY,
  });

  // Handle company filter changes — reset pagination on filter change
  const handleCompanyFilterChange = useCallback(
    (companyId: string | null) => {
      setPaginationFor('contacts', { ...paginationState, pageIndex: 0 });
      if (companyId) {
        setSearchParams(
          (prev) => {
            prev.set('company', companyId);
            return prev;
          },
          { replace: true }
        );
        trackFeatureUsage('contacts_filtered_by_company');
      } else {
        setSearchParams(
          (prev) => {
            prev.delete('company');
            return prev;
          },
          { replace: true }
        );
      }
    },
    [paginationState, setPaginationFor, setSearchParams, trackFeatureUsage]
  );

  // Story 55.3: toggle the "unverified 6+ months" filter via the `stale` URL
  // param. Resets pagination to page 1 on change (like the company filter).
  const toggleVerificationStale = useCallback(() => {
    setPaginationFor('contacts', { ...paginationState, pageIndex: 0 });
    setSearchParams(
      (prev) => {
        if (prev.get('stale') === '1') {
          prev.delete('stale');
        } else {
          prev.set('stale', '1');
        }
        return prev;
      },
      { replace: true }
    );
    trackFeatureUsage('contacts_filtered_by_staleness');
  }, [paginationState, setPaginationFor, setSearchParams, trackFeatureUsage]);

  // Story 95.3: toggle "People I know" via the `known` URL param; resets
  // pagination to page 1 like the other filters.
  const toggleKnownPersonally = useCallback(() => {
    setPaginationFor('contacts', { ...paginationState, pageIndex: 0 });
    setSearchParams(
      (prev) => {
        if (prev.get('known') === '1') {
          prev.delete('known');
        } else {
          prev.set('known', '1');
        }
        return prev;
      },
      { replace: true }
    );
    trackFeatureUsage('contacts_filtered_by_known_personally');
  }, [paginationState, setPaginationFor, setSearchParams, trackFeatureUsage]);

  // Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [initialContactData, setInitialContactData] = useState<
    Partial<Contact> | undefined
  >(undefined);

  // CRUD operations
  const { submitting, localError, handleDeleteContact } = useContactsCRUD({
    refetch,
    clearCache,
    trackFeatureUsage,
  });

  const handleAddContact = useCallback(() => {
    setInitialContactData(undefined); // Clear any previous search-to-create data
    setShowAddModal(true);
    trackFeatureUsage('contact_add_modal_opened');
  }, [trackFeatureUsage]);

  const handleEditContact = useCallback(
    (contact: Contact) => {
      setEditingContact(contact);
      setShowEditModal(true);
      trackFeatureUsage('contact_edit_modal_opened');
    },
    [trackFeatureUsage]
  );

  const handleCloseModals = useCallback(() => {
    setShowAddModal(false);
    setShowEditModal(false);
    setEditingContact(null);
    setInitialContactData(undefined);
  }, []);

  /**
   * Handle creating a contact from search term (empty state "Create as new contact" button).
   * Parses the search term into first/last name and opens the add modal with pre-filled data.
   */
  const handleCreateFromSearch = useCallback(
    (searchTerm: string) => {
      const { firstName, lastName } = parseNameFromSearch(searchTerm);
      setInitialContactData({ firstName, lastName });
      setShowAddModal(true);
      trackFeatureUsage('contact_created_from_search');
    },
    [trackFeatureUsage]
  );

  const handleExport = useCallback(() => {
    trackFeatureUsage('contacts_export_dialog_opened');
    setShowExportDialog(true);
  }, [trackFeatureUsage]);

  return {
    contacts,
    loading,
    error,
    submitting,
    localError,
    totalContacts,
    pagination,
    setPagination,
    companyFilter,
    handleCompanyFilterChange,
    verificationStale,
    toggleVerificationStale,
    knownPersonally,
    toggleKnownPersonally,
    // Text search (Story 3.1)
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    hasSearched,
    searchHasMore,
    searchError,
    clearSearch,
    refreshSearch,
    // Modal state
    showAddModal,
    showEditModal,
    editingContact,
    initialContactData,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleCloseModals,
    handleExport,
    showExportDialog,
    setShowExportDialog,
    refetch,
    handleCreateFromSearch,
  };
}
