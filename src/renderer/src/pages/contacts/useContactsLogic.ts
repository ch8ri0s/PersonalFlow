// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactsLogic - Business logic hook for Contacts page
 * Manages contact state, CRUD operations, and modal handling
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Contact } from '../../types';
import { useContacts, useAnalytics, useCompany } from '../../hooks';
import { useContactTextSearch } from '../../hooks/domain/useContactTextSearch';
import type { ContactSearchResult } from '../../hooks/domain/useContactTextSearch';
import { useContactsCRUD } from './useContactsCRUD';
import { logger } from '../../utils/logger';
import { analyticsService } from '../../services/AnalyticsService';
import { Company } from '../../types/entities';
import { parseNameFromSearch } from '../../utils/nameParser';
import { useUIStore } from '../../stores/uiStore';
import { contactClient } from '../../ipc/clients';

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
  companyFilterName: string | null;
  handleCompanyFilterChange: (
    companyId: string | null,
    companyName?: string
  ) => void;

  // Story 55.3: "unverified 6+ months" staleness filter
  verificationStale: boolean;
  toggleVerificationStale: () => void;

  // Text search (Story 3.1)
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchResults: ContactSearchResult[];
  isSearching: boolean;
  hasSearched: boolean;
  searchError: string | null;
  clearSearch: () => void;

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
  handleCreateContact: (contactData: Partial<Contact>) => Promise<void>;
  handleUpdateContact: (
    contactId: string,
    updates: Partial<Contact>
  ) => Promise<void>;
  handleCloseModals: () => void;
  handleExport: () => void;
  showExportDialog: boolean;
  setShowExportDialog: (open: boolean) => void;
  handleImport: (file: File) => Promise<void>;
  refetch: () => void;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
  /** Handler for creating contact from search term (empty state) */
  handleCreateFromSearch: (searchTerm: string) => void;
}

// Helper function for import
async function importContacts(file: File): Promise<number> {
  const fileContent = await file.text();
  const response = await contactClient.import({
    data: fileContent,
    format: file.name.endsWith('.csv') ? 'csv' : 'json',
  });

  if (!response.success) {
    throw new Error(response.error || 'Import failed');
  }

  const imported = response.data.imported;
  logger.info(`Imported ${imported} contacts`);
  return imported;
}

export function useContactsLogic(): UseContactsLogicReturn {
  const [searchParams, setSearchParams] = useSearchParams();
  const companyFilter = searchParams.get('company');
  const [companyFilterName, setCompanyFilterName] = useState<string | null>(
    null
  );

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

  // Build backend filters (company filter + verification staleness). The
  // getByType handler explicitly reads `verification_stale` from filters.
  const filters = useMemo(() => {
    const built: Record<string, unknown> = {};
    if (companyFilter) built.company_id = companyFilter;
    if (verificationStale) built.verification_stale = true;
    return Object.keys(built).length > 0 ? built : undefined;
  }, [companyFilter, verificationStale]);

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

  // Targeted single-entity lookup for the filter chip's company name — NOT
  // an unbounded useCompanies() fetch of every company just to resolve one
  // name. Reuses useCompany()'s own skip-when-empty-id + cache behavior.
  const { data: companyFilterEntity } = useCompany(companyFilter ?? '');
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
  } = useContactTextSearch({ debounceMs: 100, limit: 50 });

  // Track contacts page view on mount
  useEffect(() => {
    analyticsService.trackPageView('contacts');
  }, []);

  // Look up company name when filter is set but name is not known
  useEffect(() => {
    if (companyFilter && !companyFilterName && companyFilterEntity) {
      setCompanyFilterName((companyFilterEntity as Company).name);
    }
  }, [companyFilter, companyFilterName, companyFilterEntity]);

  // Handle company filter changes — reset pagination on filter change
  const handleCompanyFilterChange = useCallback(
    (companyId: string | null, companyName?: string) => {
      setPaginationFor('contacts', { ...paginationState, pageIndex: 0 });
      if (companyId) {
        setSearchParams(
          (prev) => {
            prev.set('company', companyId);
            return prev;
          },
          { replace: true }
        );
        setCompanyFilterName(companyName || null);
        trackFeatureUsage('contacts_filtered_by_company');
      } else {
        setSearchParams(
          (prev) => {
            prev.delete('company');
            return prev;
          },
          { replace: true }
        );
        setCompanyFilterName(null);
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

  // Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [initialContactData, setInitialContactData] = useState<
    Partial<Contact> | undefined
  >(undefined);

  // CRUD operations
  const {
    submitting,
    localError,
    handleDeleteContact,
    handleCreateContact,
    handleUpdateContact,
  } = useContactsCRUD({
    refetch,
    clearCache,
    trackFeatureUsage,
    setShowAddModal,
    setShowEditModal,
    setEditingContact,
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

  const handleImport = useCallback(
    async (file: File) => {
      try {
        trackFeatureUsage('contacts_import_started');
        const count = await importContacts(file);
        trackFeatureUsage('contacts_imported', { count });
        await refetch();
      } catch (err) {
        logger.error('Import error:', err as Record<string, any>);
      }
    },
    [refetch, trackFeatureUsage]
  );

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
    companyFilterName,
    handleCompanyFilterChange,
    verificationStale,
    toggleVerificationStale,
    // Text search (Story 3.1)
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    hasSearched,
    searchError,
    clearSearch,
    // Modal state
    showAddModal,
    showEditModal,
    editingContact,
    initialContactData,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleCreateContact,
    handleUpdateContact,
    handleCloseModals,
    handleExport,
    showExportDialog,
    setShowExportDialog,
    handleImport,
    refetch,
    onCloseModals: handleCloseModals,
    onCreateContact: handleCreateContact,
    onUpdateContact: handleUpdateContact,
    handleCreateFromSearch,
  };
}
