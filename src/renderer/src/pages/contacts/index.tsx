/**
 * Contacts Page - Refactored version
 * Main container for contact management
 */

import React, { useMemo } from 'react';
import { Search, X } from 'lucide-react';
import { VirtualizedContactTable } from '../../components/ContactTable/VirtualizedContactTable';
import { PageHeader } from '../../components/molecules/PageHeader';
import { TableCard } from '../../components/organisms/TableCard';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { ErrorMessage } from '../../components/ErrorMessage';
import { CompanyFilterDropdown } from '../../components/CompanyFilterDropdown';
import { SearchEmptyState } from '../../components/contacts';
import { Input } from '../../ui/shadcn/input';
import { Button } from '../../ui/shadcn/button';
import { ContactActions } from './ContactActions';
import { ContactModals } from './ContactModals';
import { useContactsLogic } from './useContactsLogic';
import { useTranslation } from '../../hooks';
import { Contact } from '../../types';
import type { HighlightRanges } from '../../hooks/domain/useContactTextSearch';

/**
 * Contacts Page Component
 * Reduced from 564 lines to ~70 lines
 * Business logic extracted to useContactsLogic hook
 */
export const ContactsPage: React.FC = () => {
  const { tContacts, t } = useTranslation();
  const contactsLogic = useContactsLogic();
  const {
    contacts,
    loading,
    error,
    submitting,
    localError,
    companyFilter,
    companyFilterName,
    handleCompanyFilterChange,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleExport,
    handleCreateFromSearch,
    // Text search (Story 3.1)
    searchQuery,
    setSearchQuery,
    searchResults,
    isSearching,
    hasSearched,
    searchError,
    clearSearch,
  } = contactsLogic;

  // Transform search results to Contact[] format for the table
  const searchResultContacts = useMemo<Contact[]>(() => {
    if (!searchResults || searchResults.length === 0) return [];

    return searchResults.map((result) => {
      const entity = result.entity;
      const props = entity.properties || {};

      return {
        id: entity.id,
        firstName: props.first_name || '',
        lastName: props.last_name || '',
        email: props.email || props.primary_email || '',
        phone: props.phone || props.primary_phone || '',
        company: props.company || '',
        companyId: props.company_id,
        jobTitle: props.job_title || '',
        bio: props.bio || props.notes || '',
        linkedinUrl: props.linkedin_url || '',
        createdAt: entity.properties?.created_at,
        updatedAt: entity.properties?.updated_at,
      } as Contact;
    });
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
    if (searchQuery && searchQuery.length > 0) {
      return searchResultContacts;
    }
    return contacts;
  }, [searchQuery, searchResultContacts, contacts]);

  // Determine loading state
  const isLoadingContacts = loading || isSearching;

  // Determine if we should show the empty search state (AC #4)
  const showSearchEmptyState =
    searchQuery &&
    searchQuery.length > 0 &&
    hasSearched &&
    !isSearching &&
    displayContacts.length === 0;

  if (loading && (!contacts || !contacts.length)) {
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

  // Build description with search/filter context
  const getDescription = () => {
    const parts = [tContacts('subtitle')];
    if (companyFilterName) {
      parts.push(`Showing contacts at ${companyFilterName}`);
    }
    if (searchQuery && hasSearched) {
      parts.push(
        `${displayContacts.length} result${displayContacts.length !== 1 ? 's' : ''} for "${searchQuery}"`
      );
    }
    return parts.join(' • ');
  };

  return (
    <div className="flex h-full flex-col" data-testid="page-contacts">
      <PageHeader
        title={tContacts('title')}
        description={getDescription()}
        actions={
          <div className="flex items-center gap-4">
            {/* Text Search Input (Story 3.1) */}
            <div className="relative" data-testid="contacts-search">
              <Search
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="text"
                placeholder={
                  t('accessibility.searchPlaceholder') || 'Search contacts...'
                }
                value={searchQuery}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setSearchQuery(e.target.value)
                }
                className="w-64 pl-9 pr-8"
                data-testid="contacts-search-input"
                aria-label={
                  t('accessibility.searchContacts') || 'Search contacts'
                }
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0"
                  onClick={clearSearch}
                  aria-label={t('accessibility.clearSearch') || 'Clear search'}
                  data-testid="contacts-search-clear"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
              {searchError && (
                <p
                  className="absolute -bottom-5 left-0 text-xs text-destructive"
                  role="alert"
                  data-testid="contacts-search-error"
                >
                  {searchError}
                </p>
              )}
            </div>
            <CompanyFilterDropdown
              value={companyFilter}
              onChange={handleCompanyFilterChange}
              placeholder={
                tContacts('filterByCompany') || 'Filter by company...'
              }
              data-testid="contacts-company-filter"
            />
            <ContactActions
              onAddContact={handleAddContact}
              onExport={handleExport}
              disabled={submitting}
            />
          </div>
        }
        data-testid="page-contacts-header"
      />
      <div
        className="flex-1 overflow-hidden p-6"
        data-testid="page-contacts-content"
      >
        <TableCard
          title={`${tContacts('allContacts')} (${displayContacts?.length ?? 0})`}
          data-testid="page-contacts-table-card"
        >
          {showSearchEmptyState ? (
            <SearchEmptyState
              searchQuery={searchQuery}
              onCreateContact={handleCreateFromSearch}
              onClearSearch={clearSearch}
              noResultsMessage={
                t('accessibility.noResultsFound') || 'No results found'
              }
              clearSearchLabel={
                t('accessibility.clearSearch') || 'Clear search'
              }
              createContactLabel={
                t('accessibility.createAsNewContact') || 'Create as new contact'
              }
            />
          ) : (
            <VirtualizedContactTable
              contacts={displayContacts ?? []}
              onEditContact={handleEditContact}
              onDeleteContact={handleDeleteContact}
              onCreateFromSearch={handleCreateFromSearch}
              isLoading={isLoadingContacts}
              error={localError}
              highlightMap={searchHighlightMap}
              data-testid="page-contacts-table"
            />
          )}
        </TableCard>
      </div>
      <ContactModals {...contactsLogic} />
    </div>
  );
};

export default ContactsPage;
