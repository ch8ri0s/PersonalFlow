// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function, complexity, max-lines */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Contact, ContactUpdateResponse } from '../types/contacts';
import { Building, Plus, X, Tag as TagIcon } from 'lucide-react';
import { Button } from '../ui';
import { Badge } from '../ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui';
import {
  TableContainer,
  Table,
  TableHeader,
  TableFooter,
  TablePagination,
  TableSearchBar,
  TableLoadingState,
  TableErrorState,
  TableEmptyState,
  FilterTag,
} from '../ui';
import { ConfirmationModal } from '../ui';

// Import hooks
import { useContactTableState } from './ContactTable/hooks/useContactTableState';
import { useContactTableFilters } from './ContactTable/hooks/useContactTableFilters';
import { useContactTableActions } from './ContactTable/hooks/useContactTableActions';
import { useContactTableAnalytics } from './ContactTable.analytics';

// Import components
import { ContactTableRow } from './ContactTable/components/ContactTableRow';
import { ManualMergeDialog } from './DuplicateManagement';

// Define table columns - will be translated in component
const getTableColumns = (t: any) => [
  { id: 'person', label: t('contacts.person'), sortable: false },
  { id: 'lastName', label: t('contacts.nameLast'), sortable: true },
  { id: 'firstName', label: t('contacts.nameFirst'), sortable: true },
  { id: 'email', label: t('contacts.email'), sortable: true },
  { id: 'phone', label: t('contacts.phone'), sortable: true },
  { id: 'company', label: t('contacts.company'), sortable: true },
  { id: 'actions', label: t('common.actions'), sortable: false, width: '24' },
];

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  settings?: any;
  onSettingsChange?: (newSettings: any) => void;
  onUpdateContact?: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ContactUpdateResponse>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  onRetry?: () => void;
  onEnhanceContact?: (contactId: string) => void;
}

const ContactTable: React.FC<ContactTableProps> = ({
  contacts,
  isLoading,
  error,
  settings,
  onSettingsChange,
  onUpdateContact,
  onDeleteContact,
  onRetry,
  onEnhanceContact,
}) => {
  const { t } = useTranslation();
  const tableColumns = getTableColumns(t);

  // Table state management
  const tableState = useContactTableState({
    contacts,
    defaultSortField: settings?.sortField || 'lastName',
    defaultSortDirection: settings?.sortDirection || 'asc',
    defaultItemsPerPage: settings?.contactsPerPage || 20,
  });

  // Filter management
  const filters = useContactTableFilters({ contacts });

  // Actions management
  const actions = useContactTableActions({
    onUpdateContact,
    onDeleteContact,
    onEnhanceContact,
  });

  // Analytics
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage: tableState.currentPage,
    itemsPerPage: tableState.itemsPerPage,
    searchQuery: tableState.searchValue,
    appliedFilters: {
      tags: filters.selectedTags,
      companies: filters.selectedCompanies,
    },
    sortField: tableState.sortField,
    sortDirection: tableState.sortDirection,
  });

  // Apply filters to processed contacts
  const filteredContacts = React.useMemo(() => {
    return filters.applyFilters(tableState.processedContacts);
  }, [tableState.processedContacts, filters]);

  // Update pagination when filtered contacts change
  React.useEffect(() => {
    const totalPages = Math.ceil(
      filteredContacts.length / tableState.itemsPerPage
    );
    if (tableState.currentPage > totalPages && totalPages > 0) {
      tableState.setCurrentPage(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredContacts, tableState.itemsPerPage]);

  // Get paginated contacts from filtered list
  const paginatedContacts = React.useMemo(() => {
    const startIndex = (tableState.currentPage - 1) * tableState.itemsPerPage;
    const endIndex = Math.min(
      startIndex + tableState.itemsPerPage,
      filteredContacts.length
    );
    return filteredContacts.slice(startIndex, endIndex);
  }, [filteredContacts, tableState.currentPage, tableState.itemsPerPage]);

  // Manual merge of exactly two selected contacts
  const [showMergeDialog, setShowMergeDialog] = React.useState(false);
  const canMergeSelection = tableState.selectedContactIds.length === 2;

  // Handle bulk delete
  const handleBulkDelete = async () => {
    if (tableState.selectedContactIds.length === 0) return;

    if (
      window.confirm(
        t('contacts.areYouSureDeleteMultiple', {
          count: tableState.selectedContactIds.length,
        })
      )
    ) {
      await actions.deleteBulkContacts(tableState.selectedContactIds);
      tableState.clearSelection();
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <TableLoadingState
        message={t('contacts.loadingContacts')}
        data-testid="contact-table-loading"
      />
    );
  }

  // Error state
  if (error) {
    return (
      <TableErrorState
        error={error || t('common.error')}
        onRetry={onRetry}
        data-testid="contact-table-error"
      />
    );
  }

  // Empty state
  if (contacts.length === 0) {
    return (
      <TableEmptyState
        title={t('contacts.noContactsYet')}
        description={t('contacts.startByAdding')}
        icon={Plus}
        action={{
          label: t('contacts.addContact'),
          onClick: () => {
            // Handle add contact action
          },
        }}
        data-testid="contact-table-empty"
      />
    );
  }

  // Render table
  const renderTable = () => (
    <TableContainer data-testid="contact-table-container-inner">
      <Table data-testid="contact-table-table">
        <TableHeader
          columns={tableColumns}
          sortField={tableState.sortField}
          sortDirection={tableState.sortDirection}
          onSort={tableState.toggleSort}
          showCheckbox={true}
          allSelected={tableState.isAllSelected}
          onSelectAll={tableState.toggleSelectAll}
          data-testid="contact-table-header"
        />
        <tbody
          className="bg-[var(--surface-default)] divide-y divide-[var(--color-gray-200)] dark:divide-[var(--color-gray-700)]"
          data-testid="contact-table-body"
        >
          {paginatedContacts.map((contact, idx) => (
            <ContactTableRow
              key={contact.id}
              contact={contact}
              index={idx}
              isSelected={tableState.selectedContactIds.includes(contact.id)}
              onToggleSelection={tableState.toggleRowSelection}
              onUpdateField={actions.updateContactField}
              onDelete={actions.deleteContact}
              onEnhance={actions.enhanceContact}
              onContactView={analytics.trackContactView}
              data-testid={`contact-table-row-${contact.id}`}
            />
          ))}
        </tbody>
        <TableFooter
          columns={tableColumns}
          data={filteredContacts}
          columnCalculations={{}}
          onCalculationChange={() => {}}
          totalCount={filteredContacts.length}
          showCheckbox={true}
          data-testid="contact-table-footer"
        />
      </Table>

      <TablePagination
        currentPage={tableState.currentPage}
        totalPages={Math.ceil(
          filteredContacts.length / tableState.itemsPerPage
        )}
        itemsPerPage={tableState.itemsPerPage}
        totalItems={filteredContacts.length}
        startIndex={(tableState.currentPage - 1) * tableState.itemsPerPage + 1}
        endIndex={Math.min(
          tableState.currentPage * tableState.itemsPerPage,
          filteredContacts.length
        )}
        onPageChange={tableState.setCurrentPage}
        onItemsPerPageChange={(newItemsPerPage) => {
          tableState.setItemsPerPage(newItemsPerPage);
          if (onSettingsChange) {
            onSettingsChange({
              ...settings,
              contactsPerPage: newItemsPerPage,
            });
          }
        }}
        showItemsPerPageSelector={true}
        data-testid="contact-table-pagination"
      />
    </TableContainer>
  );

  return (
    <div className="flex flex-col h-full" data-testid="contact-table-container">
      {/* Search and Filter Controls */}
      <div
        className="bg-[var(--surface-default)] px-4 py-3 border-b border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]"
        data-testid="contact-table-controls"
      >
        <div className="flex flex-col gap-3">
          {/* Search Bar */}
          <div
            className="flex items-center gap-3"
            data-testid="contact-table-search-row"
          >
            <TableSearchBar
              searchValue={tableState.searchValue}
              onSearchChange={(value: string) => {
                tableState.setSearchValue(value);
                analytics.trackContactSearch(value, filteredContacts.length);
              }}
              placeholder={t('contacts.searchContacts')}
              className="flex-1"
              data-testid="contact-table-search-bar"
            />

            {/* Filter Dropdowns */}
            <div
              className="flex items-center gap-2"
              data-testid="contact-table-filters"
            >
              {/* Tags Filter */}
              {filters.availableTags.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid="contact-table-filter-tags-trigger"
                    >
                      <TagIcon className="h-4 w-4 mr-2" />
                      {t('contacts.tags')}
                      {filters.selectedTags.length > 0 && (
                        <Badge
                          variant="outline"
                          className="ml-2"
                          data-testid="contact-table-filter-tags-count"
                        >
                          {filters.selectedTags.length}
                        </Badge>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-56"
                    data-testid="contact-table-filter-tags-menu"
                  >
                    {filters.availableTags.map((tag) => (
                      <DropdownMenuItem
                        key={tag}
                        onClick={() => {
                          filters.toggleTag(tag);
                          analytics.trackContactFilter(
                            'tag',
                            tag,
                            filteredContacts.length
                          );
                        }}
                        data-testid={`contact-table-filter-tag-${tag}`}
                      >
                        <input
                          type="checkbox"
                          checked={filters.selectedTags.includes(tag)}
                          className="mr-2"
                          readOnly
                        />
                        {tag}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Companies Filter */}
              {filters.availableCompanies.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      data-testid="contact-table-filter-companies-trigger"
                    >
                      <Building className="h-4 w-4 mr-2" />
                      {t('navigation.companies')}
                      {filters.selectedCompanies.length > 0 && (
                        <Badge
                          variant="outline"
                          className="ml-2"
                          data-testid="contact-table-filter-companies-count"
                        >
                          {filters.selectedCompanies.length}
                        </Badge>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-56"
                    data-testid="contact-table-filter-companies-menu"
                  >
                    {filters.availableCompanies.map((company) => (
                      <DropdownMenuItem
                        key={company}
                        onClick={() => {
                          filters.toggleCompany(company);
                          analytics.trackContactFilter(
                            'company',
                            company,
                            filteredContacts.length
                          );
                        }}
                        data-testid={`contact-table-filter-company-${company}`}
                      >
                        <input
                          type="checkbox"
                          checked={filters.selectedCompanies.includes(company)}
                          className="mr-2"
                          readOnly
                        />
                        {company}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {/* Clear Filters */}
              {filters.hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={filters.clearFilters}
                  data-testid="contact-table-clear-filters-button"
                >
                  <X className="h-4 w-4 mr-2" />
                  {t('contacts.clearFilters')}
                </Button>
              )}
            </div>
          </div>

          {/* Selected Items Actions */}
          {tableState.selectedContactIds.length > 0 && (
            <div
              className="flex items-center gap-3 p-2 bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 rounded"
              data-testid="contact-table-selected-actions"
            >
              <span
                className="text-sm font-medium"
                data-testid="contact-table-selected-count"
              >
                {tableState.selectedContactIds.length} {t('contacts.selected')}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowMergeDialog(true)}
                disabled={!canMergeSelection}
                title={
                  canMergeSelection ? undefined : t('contacts.mergeRequiresTwo')
                }
                data-testid="contact-table-merge-selected-button"
              >
                {t('contacts.mergeSelected')}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleBulkDelete}
                data-testid="contact-table-delete-selected-button"
              >
                {t('contacts.deleteSelected')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={tableState.clearSelection}
                data-testid="contact-table-clear-selection-button"
              >
                {t('contacts.clearSelection')}
              </Button>
            </div>
          )}

          {/* Active Filters Display */}
          {filters.hasActiveFilters && (
            <div
              className="flex flex-wrap gap-2"
              data-testid="contact-table-active-filters"
            >
              {filters.selectedTags.map((tag) => (
                <FilterTag
                  key={`tag-${tag}`}
                  label={`Tag: ${tag}`}
                  onRemove={() => filters.toggleTag(tag)}
                  data-testid={`contact-table-active-filter-tag-${tag}`}
                />
              ))}
              {filters.selectedCompanies.map((company) => (
                <FilterTag
                  key={`company-${company}`}
                  label={`Company: ${company}`}
                  onRemove={() => filters.toggleCompany(company)}
                  data-testid={`contact-table-active-filter-company-${company}`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div data-testid="contact-table-table-wrapper">{renderTable()}</div>

      {/* Manual Merge Dialog (exactly two selected contacts) */}
      <ManualMergeDialog
        open={showMergeDialog && canMergeSelection}
        entityIds={tableState.selectedContactIds}
        entityType="Contact"
        onClose={() => setShowMergeDialog(false)}
        onMerged={tableState.clearSelection}
      />

      {/* Delete Confirmation Modal */}
      {actions.deleteModalContact && (
        <ConfirmationModal
          isOpen={!!actions.deleteModalContact}
          onClose={() => actions.setDeleteModalContact(null)}
          onConfirm={() => {
            if (actions.deleteModalContact) {
              actions.confirmDeleteContact(actions.deleteModalContact);
            }
          }}
          title={t('contacts.deleteModalTitle')}
          message={t('contacts.deleteConfirmation', {
            name:
              actions.deleteModalContact.displayName &&
              actions.deleteModalContact.displayName !== 'Unnamed Contact'
                ? actions.deleteModalContact.displayName
                : `${actions.deleteModalContact.firstName || ''} ${actions.deleteModalContact.lastName || ''}`.trim() ||
                  'Unnamed Contact',
          })}
          confirmText={t('common.delete')}
          data-testid="contact-table-delete-modal"
        />
      )}
    </div>
  );
};

export default ContactTable;
