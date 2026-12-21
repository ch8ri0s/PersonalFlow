// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts Page - Refactored version
 * Main container for contact management
 */

import React, { useCallback, useMemo } from 'react';
import type { ExportScope } from '../../components/export/ExportDialog';
import { Plus, ShieldAlert } from 'lucide-react';
import { VirtualizedContactTable } from '../../components/ContactTable/VirtualizedContactTable';
import { PageHeader } from '../../components/molecules/PageHeader';
import { TableCard } from '../../components/organisms/TableCard';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { ErrorMessage } from '../../components/ErrorMessage';
import { CompanyFilterDropdown } from '../../components/CompanyFilterDropdown';
import { ContactActions } from './ContactActions';
import { ContactModals } from './ContactModals';
import {
  ExportDialog,
  EXPORT_MAX_CONTACTS,
} from '../../components/export/ExportDialog';
import { useContactsLogic } from './useContactsLogic';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { Contact } from '../../types';
import type {
  HighlightRanges,
  ContactSearchResult,
} from '../../hooks/domain/useContactTextSearch';
import { useUIStore } from '../../stores/uiStore';
import { entityDirectClient } from '../../ipc/clients';
import { TypedRecordsToolbar } from '../../components/records/TypedRecordsToolbar';
import { useTypedRecords } from '../../components/records/useTypedRecords';
import { useRecordColumns } from '../../components/records/useRecordColumns';
import { SearchMoreResultsHint } from '../../components/shared/SearchMoreResultsHint';
import { NoContactsChoices } from './NoContactsChoices';
import { isNoContactsState } from './noContactsState';

/**
 * Map one text-search result to the table's `Contact` shape. `searchClient`
 * transforms IPC responses to camelCase (`deepTransformKeysToCamel`), so
 * `entity.properties` keys are camelCase here. Extracted to module scope so its
 * fallback chains don't inflate the page component's cognitive complexity.
 */
function searchResultToContact(result: ContactSearchResult): Contact {
  const entity = result.entity;
  const props = entity.properties || {};
  return {
    id: entity.id,
    firstName: props.firstName || '',
    lastName: props.lastName || '',
    email: props.email || props.primaryEmail || '',
    phone: props.phone || props.primaryPhone || '',
    company: props.company || '',
    companyId: props.companyId,
    jobTitle: props.jobTitle || '',
    bio: props.bio || props.notes || '',
    linkedinUrl: props.linkedinUrl || '',
    createdAt: props.createdAt,
    updatedAt: props.updatedAt,
  } as Contact;
}

/**
 * Contacts Page Component
 * Reduced from 564 lines to ~70 lines
 * Business logic extracted to useContactsLogic hook
 */
export const ContactsPage: React.FC = () => {
  const { tContacts, tCommon, t } = useTranslation();
  const contactsLogic = useContactsLogic();
  const records = useTypedRecords();
  const [selectedContactIds, setSelectedContactIds] = React.useState<string[]>(
    []
  );
  const {
    contacts,
    loading,
    error,
    submitting,
    localError,
    companyFilter,
    handleCompanyFilterChange,
    verificationStale,
    toggleVerificationStale,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleExport,
    showExportDialog,
    setShowExportDialog,
    handleCreateFromSearch,
    // Text search, driven by the table's search box (`onSearchTermChange`)
    searchQuery,
    setSearchQuery,
    searchResults: allSearchResults,
    hasSearched,
    searchHasMore,
  } = contactsLogic;

  // The table searches contacts only (Story 90.3); companies are still
  // dropped defensively, as the hook's result type allows them.
  const searchResults = useMemo(
    () => allSearchResults?.filter((r) => r.entity.type !== 'Company') ?? [],
    [allSearchResults]
  );

  // A merge or bulk delete changes which contacts exist: reload the page
  // and, when a search is active, the search results the table shows.
  const { refetch: refetchContacts, refreshSearch } = contactsLogic;
  const handleBulkOperationComplete = useCallback(() => {
    refetchContacts();
    refreshSearch();
  }, [refetchContacts, refreshSearch]);

  // Sort change handler — updates Zustand store and resets to page 1
  const handleSortChange = useCallback(
    (sort: { field: string; direction: 'asc' | 'desc' } | null) => {
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 0,
        pageSize: contactsLogic.pagination.pageSize,
        sort,
      });
    },
    [contactsLogic.pagination.pageSize]
  );

  // Transform search results to Contact[] format for the table
  const searchResultContacts = useMemo<Contact[]>(() => {
    if (!searchResults || searchResults.length === 0) return [];
    return searchResults.map(searchResultToContact);
  }, [searchResults]);

  // Build highlight map from search results (for AC #2, #3 highlighting)
  const searchHighlightMap = useMemo<
    Map<string, HighlightRanges> | undefined
  >(() => {
    if (!searchResults || searchResults.length === 0 || !searchQuery) {
      return undefined;
    }

    const map = new Map<string, HighlightRanges>();
    for (const result of searchResults) {
      if (result.highlightRanges) {
        map.set(result.entity.id, result.highlightRanges);
      }
    }
    return map.size > 0 ? map : undefined;
  }, [searchResults, searchQuery]);

  // Determine which contacts to show: search results or all contacts
  const displayContacts = useMemo(() => {
    if (records.filterActive) return records.filtered.contacts;
    // Until the first answer arrives, keep the current page on screen rather
    // than flashing an empty table.
    if (searchQuery && hasSearched) return searchResultContacts;
    return contacts;
  }, [
    records.filterActive,
    records.filtered.contacts,
    searchQuery,
    hasSearched,
    searchResultContacts,
    contacts,
  ]);
  const recordColumns = useRecordColumns(
    records.attributes,
    displayContacts ?? []
  );

  // Determine loading state
  // Not `isSearching`: the loading state replaces the table, search box
  // included, which would drop focus on every keystroke.
  const isLoadingContacts = loading || records.filtered.loading;

  const isSearchActive = Boolean(searchQuery && searchQuery.length > 0);
  // Typed-records filter mode renders in-memory rows, like text search.
  const isInMemory = isSearchActive || records.filterActive;

  const resolveExportContactIds = useCallback(
    async (scope: ExportScope): Promise<string[]> => {
      if (scope === 'selected') return selectedContactIds;
      if (scope === 'filtered') {
        // Current filter = active text search results (already in memory).
        return searchResults?.map((r) => r.entity.id) ?? [];
      }
      // 'all' — fetch all Contact entity IDs from the KG. Fetch one past the
      // cap so we can detect over-limit before the IPC schema validator rejects.
      const response = await entityDirectClient.getByType({
        type: 'Contact',
        lightweight: true,
        limit: EXPORT_MAX_CONTACTS + 1,
      });
      if (!response?.success) {
        throw new Error(response?.error || 'Failed to load contact list');
      }
      const entities = (response.data?.entities ?? []) as { id: string }[];
      if (entities.length > EXPORT_MAX_CONTACTS) {
        throw new Error(
          `Cannot export ${entities.length}+ contacts. Maximum is ${EXPORT_MAX_CONTACTS} per export.`
        );
      }
      return entities.map((e) => e.id);
    },
    [selectedContactIds, searchResults]
  );

  const filteredScopeHint = companyFilter
    ? t('export.filterLimitationNote', {
        defaultValue:
          'Note: only the text search is applied — the company filter is not included in the exported set.',
      })
    : null;

  // In text-search mode the table renders in-memory results, so server-side
  // pagination/sort are disabled (props omitted). Collapsing these into one
  // object keeps the JSX flat (one branch instead of four ternaries).
  const serverTableProps = isInMemory
    ? {}
    : {
        totalContacts: contactsLogic.totalContacts,
        serverPagination: contactsLogic.pagination,
        onServerPaginationChange: contactsLogic.setPagination,
        onSortChange: handleSortChange,
      };

  const noContacts = isNoContactsState({
    loading: isLoadingContacts,
    hasError: Boolean(error || localError),
    searchQuery: searchQuery ?? '',
    companyFilter,
    verificationStale,
    recordsFilterActive: records.filterActive,
    contactCount: contacts?.length ?? 0,
    totalContacts: contactsLogic.totalContacts,
  });

  if (loading && !contacts?.length) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="page-contacts-loading"
      >
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="page-contacts-error"
      >
        <ErrorMessage message={error.message} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col px-6 py-5" data-testid="page-contacts">
      <PageHeader
        title={`${tContacts('title')} · ${isInMemory ? (displayContacts?.length ?? 0) : contactsLogic.totalContacts}`}
        actions={
          <div className="flex items-center gap-4">
            <CompanyFilterDropdown
              value={companyFilter}
              onChange={handleCompanyFilterChange}
              placeholder={
                tContacts('filterByCompany') || 'Filter by company...'
              }
              data-testid="contacts-company-filter"
            />
            <Button
              type="button"
              variant={verificationStale ? 'default' : 'outline'}
              onClick={toggleVerificationStale}
              aria-pressed={verificationStale}
              className="h-9 px-3"
              data-testid="contacts-staleness-filter"
            >
              <ShieldAlert className="h-4 w-4 mr-2" aria-hidden="true" />
              {tContacts('filterUnverified')}
            </Button>
            <Button
              onClick={handleAddContact}
              className="h-9 px-4 btn-action"
              data-testid="page-contacts-create-button"
            >
              <Plus className="h-4 w-4 mr-2" />
              {tCommon('create')}
            </Button>
            <ContactActions onExport={handleExport} disabled={submitting} />
          </div>
        }
        data-testid="page-contacts-header"
      />
      <TypedRecordsToolbar records={records} />
      <SearchMoreResultsHint
        visible={isSearchActive && hasSearched && searchHasMore}
        shownCount={searchResults.length}
        className="px-4 pb-2"
      />
      <div
        className="flex-1 overflow-hidden"
        data-testid="page-contacts-content"
      >
        {noContacts ? (
          <div className="flex h-full items-center justify-center overflow-y-auto p-6">
            <NoContactsChoices onCreateContact={handleAddContact} />
          </div>
        ) : (
          <TableCard title="" data-testid="page-contacts-table-card">
            <VirtualizedContactTable
              contacts={displayContacts ?? []}
              onEditContact={handleEditContact}
              onDeleteContact={handleDeleteContact}
              onCreateFromSearch={handleCreateFromSearch}
              onSearchTermChange={setSearchQuery}
              isLoading={isLoadingContacts}
              error={localError}
              highlightMap={searchHighlightMap}
              {...serverTableProps}
              onSelectedIdsChange={setSelectedContactIds}
              onBulkOperationComplete={handleBulkOperationComplete}
              extraColumns={recordColumns}
              data-testid="page-contacts-table"
            />
          </TableCard>
        )}
      </div>
      <ContactModals
        showAddModal={contactsLogic.showAddModal}
        showEditModal={contactsLogic.showEditModal}
        editingContact={contactsLogic.editingContact}
        onCloseModals={contactsLogic.handleCloseModals}
        refetch={contactsLogic.refetch}
        initialContactData={contactsLogic.initialContactData}
      />
      {showExportDialog && (
        <ExportDialog
          open={showExportDialog}
          onOpenChange={setShowExportDialog}
          initialFormat="csv"
          selectedContactIds={selectedContactIds}
          allContactsCount={contactsLogic.totalContacts}
          filteredContactsCount={
            isSearchActive ? (searchResults?.length ?? 0) : undefined
          }
          filteredScopeHint={filteredScopeHint}
          resolveContactIds={resolveExportContactIds}
        />
      )}
    </div>
  );
};

export default ContactsPage;
