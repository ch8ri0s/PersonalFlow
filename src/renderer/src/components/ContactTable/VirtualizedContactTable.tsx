// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { RowSelectionState } from '@tanstack/react-table';
import { Contact, ContactUpdateResponse } from '../../types/contacts';
import { logger } from '../../utils/logger';
import { useNavigate, useLocation } from 'react-router-dom';
import { VirtualizedDataTable } from '../ui';
import { useContactTableActions } from './hooks/useContactTableActions';
import { useContactTableAnalytics } from '../ContactTable.analytics';
import { ConfirmationModal } from '../ui';
import { useColumnPersistence } from '../../hooks';
import { BulkActionsToolbar } from './BulkActionsToolbar';
import { BulkDeleteDialog } from './BulkDeleteDialog';
import { BulkAddTagsDialog, TagOperation } from './BulkAddTagsDialog';
import { BulkRemoveTagsDialog } from './BulkRemoveTagsDialog';
import { BulkExportDialog, ExportFormat } from './BulkExportDialog';
import { useContactBulkOperations } from '../../hooks/domain/useContactBulkOperations';
import { useTranslation, useToast } from '../../hooks';
import { downloadExportFile } from './hooks/useBulkExportDownload';
import {
  useContactTableColumns,
  getDisplayName,
} from './useContactTableColumns';
import type { HighlightRanges } from '../../hooks/domain/useContactTextSearch';
import { useUIStore } from '../../stores/uiStore';
import { TagService } from '../../services/domain/TagService';
import { LoadingSpinner } from '../LoadingSpinner';

interface VirtualizedContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  onUpdateContact?: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ContactUpdateResponse>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  onEnhanceContact?: (contactId: string) => void;
  onEditContact?: (contact: Contact) => void;
  /** Callback when user wants to create contact from search term (empty state) */
  onCreateFromSearch?: (searchTerm: string) => void;
  /** Callback when bulk operation completes (for refresh) */
  onBulkOperationComplete?: () => void;
  /** Map of contact IDs to their highlight ranges for search result highlighting */
  highlightMap?: Map<string, HighlightRanges>;
  /** Total contacts from server (enables server-side pagination) */
  totalContacts?: number;
  /** Server-side pagination state */
  serverPagination?: { pageIndex: number; pageSize: number };
  /** Callback for server-side pagination changes */
  onServerPaginationChange?: (pagination: {
    pageIndex: number;
    pageSize: number;
  }) => void;
}

export const VirtualizedContactTable: React.FC<
  VirtualizedContactTableProps
> = ({
  contacts,
  isLoading,
  error,
  onUpdateContact,
  onDeleteContact,
  onEnhanceContact,
  onEditContact,
  onCreateFromSearch,
  onBulkOperationComplete,
  highlightMap,
  totalContacts,
  serverPagination,
  onServerPaginationChange,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, tContacts } = useTranslation();
  const toast = useToast();
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
  const [pageSize, setPageSize] = useState(20);

  // Sync internal pageSize with server pagination (Zustand store is source of truth)
  const effectivePageSize = serverPagination?.pageSize ?? pageSize;

  useEffect(() => {
    if (serverPagination?.pageSize && serverPagination.pageSize !== pageSize) {
      setPageSize(serverPagination.pageSize);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverPagination?.pageSize]);

  const [columnCalculations, setColumnCalculations] = useState<{
    [key: string]: string;
  }>({});

  // Row selection state
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  // Bulk operations state
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [bulkTagsDialogOpen, setBulkTagsDialogOpen] = useState(false);
  const [bulkRemoveTagsDialogOpen, setBulkRemoveTagsDialogOpen] =
    useState(false);
  const [bulkExportDialogOpen, setBulkExportDialogOpen] = useState(false);
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  // Bulk operations hook
  const bulkOps = useContactBulkOperations();

  // Get selected contact IDs
  const selectedContactIds = useMemo(() => {
    return Object.keys(rowSelection)
      .filter((key) => rowSelection[key])
      .map((index) => contacts[parseInt(index)]?.id)
      .filter(Boolean) as string[];
  }, [rowSelection, contacts]);

  // Get selected contacts with names for preview
  const selectedContactsPreview = useMemo(() => {
    return Object.keys(rowSelection)
      .filter((key) => rowSelection[key])
      .map((index) => {
        const contact = contacts[parseInt(index)];
        if (!contact) return null;
        return { id: contact.id, name: getDisplayName(contact) };
      })
      .filter(Boolean) as Array<{ id: string; name: string }>;
  }, [rowSelection, contacts]);

  const selectedCount = selectedContactIds.length;

  // Clear selection
  const handleClearSelection = useCallback(() => {
    setRowSelection({});
  }, []);

  // Fetch available tags when tags dialog opens
  useEffect(() => {
    if (bulkTagsDialogOpen || bulkRemoveTagsDialogOpen) {
      window.kg.contact
        .getAvailableTags({ limit: 50 })
        .then((result: { success: boolean; data?: { tags: string[] } }) => {
          if (result?.success && result.data?.tags) {
            setAvailableTags(result.data.tags);
          }
        })
        .catch((err) => {
          // Log error for debugging, but don't block the UI
          logger.warn('Failed to fetch available tags for bulk operations', {
            error: err instanceof Error ? err.message : String(err),
          });
        });
    }
  }, [bulkTagsDialogOpen, bulkRemoveTagsDialogOpen]);

  // Bulk delete handler with undo support
  const handleBulkDelete = useCallback(async () => {
    const result = await bulkOps.bulkDelete(selectedContactIds);
    setBulkDeleteDialogOpen(false);

    if (result) {
      handleClearSelection();

      if (result.failed === 0) {
        // Use undo toast for successful deletes
        toast.successWithUndo(
          tContacts('bulkActions.deleteSuccess', {
            count: result.successful,
          }) || `Successfully deleted ${result.successful} contacts`,
          async () => {
            const undoResult = await bulkOps.undoBulkDelete();
            if (undoResult && undoResult.successful > 0) {
              toast.success(
                tContacts('bulkActions.undoSuccess', {
                  count: undoResult.successful,
                }) || `Restored ${undoResult.successful} contacts`
              );
              onBulkOperationComplete?.();
            }
          },
          { duration: 10000 } // 10 second undo window
        );
      } else {
        // Partial success - no undo for failed items
        toast.warning(
          tContacts('bulkActions.deletePartial', {
            successful: result.successful,
            total: result.total,
            failed: result.failed,
          }) ||
            `Deleted ${result.successful} of ${result.total} contacts. ${result.failed} failed.`
        );
      }
      onBulkOperationComplete?.();
    }
  }, [
    selectedContactIds,
    bulkOps,
    tContacts,
    handleClearSelection,
    onBulkOperationComplete,
    toast,
  ]);

  // Bulk tag update handler (for add tags dialog)
  const handleBulkUpdateTags = useCallback(
    async (tags: string[], operation: TagOperation) => {
      const result = await bulkOps.bulkUpdateTags(
        selectedContactIds,
        tags,
        operation
      );
      setBulkTagsDialogOpen(false);

      if (result) {
        if (result.failed === 0) {
          toast.success(
            tContacts('bulkActions.tagsSuccess', {
              count: result.successful,
            }) || `Successfully updated tags for ${result.successful} contacts`
          );
        } else {
          toast.warning(
            tContacts('bulkActions.tagsPartial', {
              successful: result.successful,
              total: result.total,
              failed: result.failed,
            }) ||
              `Updated tags for ${result.successful} of ${result.total} contacts. ${result.failed} failed.`
          );
        }
        handleClearSelection();
        onBulkOperationComplete?.();
      }
    },
    [
      selectedContactIds,
      bulkOps,
      tContacts,
      handleClearSelection,
      onBulkOperationComplete,
      toast,
    ]
  );

  // Bulk remove tags handler (separate action per AC #2)
  const handleBulkRemoveTags = useCallback(
    async (tags: string[]) => {
      const result = await bulkOps.bulkUpdateTags(
        selectedContactIds,
        tags,
        'remove'
      );
      setBulkRemoveTagsDialogOpen(false);

      if (result) {
        if (result.failed === 0) {
          toast.success(
            tContacts('bulkActions.removeTagsSuccess', {
              count: result.successful,
            }) || `Successfully removed tags from ${result.successful} contacts`
          );
        } else {
          toast.warning(
            tContacts('bulkActions.tagsPartial', {
              successful: result.successful,
              total: result.total,
              failed: result.failed,
            }) ||
              `Removed tags from ${result.successful} of ${result.total} contacts. ${result.failed} failed.`
          );
        }
        handleClearSelection();
        onBulkOperationComplete?.();
      }
    },
    [
      selectedContactIds,
      bulkOps,
      tContacts,
      handleClearSelection,
      onBulkOperationComplete,
      toast,
    ]
  );

  // Bulk export handler
  const handleBulkExport = useCallback(
    async (format: ExportFormat) => {
      const result = await bulkOps.bulkExport(selectedContactIds, format);
      setBulkExportDialogOpen(false);

      if (result && downloadExportFile(result, format)) {
        toast.success(
          tContacts('bulkActions.exportSuccess', {
            count: result.exportedCount,
          }) || `Successfully exported ${result.exportedCount} contacts`
        );
        handleClearSelection();
      }
    },
    [selectedContactIds, bulkOps, tContacts, handleClearSelection, toast]
  );

  // Load page size from settings using IPC
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await window.kg.invoke('kg:settings:get-all');
        if (response?.success && response.data?.contactsPerPage) {
          setPageSize(response.data.contactsPerPage);
        }
      } catch {
        logger.error('Failed to load settings');
      }
    };

    loadSettings();
  }, []);

  // Listen for page size changes from Settings page or other tables
  useEffect(() => {
    const handler = (e: Event) => {
      const { key, value } = (e as CustomEvent).detail;
      if (key === 'contactsPerPage') {
        setPageSize(value);
      }
    };
    window.addEventListener('personalflow:page-size-changed', handler);
    return () =>
      window.removeEventListener('personalflow:page-size-changed', handler);
  }, []);

  // Column persistence
  useColumnPersistence({
    key: 'contact-table',
    defaultVisibility: {
      avatar: true,
      name: true,
      email: true,
      phone: true,
      company: true,
      actions: true,
    },
  });

  // Actions management
  const actions = useContactTableActions({
    onUpdateContact,
    onDeleteContact,
    onEnhanceContact,
  });

  // Analytics
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage: 1,
    itemsPerPage: contacts.length,
    searchQuery: '',
    appliedFilters: {
      tags: [],
      companies: [],
    },
    sortField: '',
    sortDirection: 'asc',
  });

  // Navigate to graph mode centered on a tag entity
  const handleTagClick = useCallback(
    async (tagName: string) => {
      const UUID_RE =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      try {
        const result = await TagService.search(tagName);
        const tagEntity = result.success
          ? result.data?.find(
              (t) => t.name?.toLowerCase() === tagName.toLowerCase()
            )
          : undefined;

        // Only center on tag entity if it has a valid UUID
        const validId =
          tagEntity?.id && UUID_RE.test(tagEntity.id) ? tagEntity.id : null;

        setGraphCenterEntity(validId);
        setGraphViewMode('tagLinked');
        switchToGraph(location.pathname);
      } catch {
        // Fallback: switch to graph tag view without centering
        setGraphCenterEntity(null);
        setGraphViewMode('tagLinked');
        switchToGraph(location.pathname);
      }
    },
    [switchToGraph, setGraphViewMode, setGraphCenterEntity, location.pathname]
  );

  // Get column definitions from hook
  const columns = useContactTableColumns({
    navigate,
    onEditContact,
    onEnhanceContact,
    deleteContact: actions.deleteContact,
    trackContactView: analytics.trackContactView,
    trackContactAction: analytics.trackContactAction,
    onTagClick: handleTagClick,
    highlightMap,
  });

  if (isLoading) {
    return (
      <div
        className="flex items-center justify-center h-64"
        data-testid="virtualized-contact-table-loading"
      >
        <LoadingSpinner size="md" centered={false} />
        <span className="ml-2 text-muted-foreground">Loading contacts...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex items-center justify-center h-64"
        data-testid="virtualized-contact-table-error"
      >
        <div className="text-center">
          <p className="text-destructive mb-2">Error loading contacts</p>
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-4"
      data-testid="virtualized-contact-table-container"
    >
      {/* Bulk Actions Toolbar */}
      <BulkActionsToolbar
        selectedCount={selectedCount}
        onClearSelection={handleClearSelection}
        onBulkDelete={() => setBulkDeleteDialogOpen(true)}
        onBulkAddTags={() => setBulkTagsDialogOpen(true)}
        onBulkRemoveTags={() => setBulkRemoveTagsDialogOpen(true)}
        onBulkExport={() => setBulkExportDialogOpen(true)}
        isLoading={bulkOps.isLoading}
      />

      <VirtualizedDataTable
        data-testid="virtualized-contact-table"
        columns={columns}
        data={contacts}
        searchColumn="name"
        searchPlaceholder={tContacts('searchPlaceholder')}
        virtualized={totalContacts === undefined}
        estimatedRowHeight={64}
        serverRowCount={totalContacts}
        serverPagination={serverPagination}
        onServerPaginationChange={onServerPaginationChange}
        overscan={5}
        pageSize={effectivePageSize}
        showColumnStats={false}
        showFooterStats={true}
        columnCalculations={columnCalculations}
        onCalculationChange={(columnId, calculationType) => {
          setColumnCalculations((prev) => ({
            ...prev,
            [columnId]: calculationType,
          }));
        }}
        persistentSettings={{
          key: 'contact-table',
          onSettingsChange: async (settings) => {
            // Save page size changes to settings using IPC
            if (settings.pageSize && settings.pageSize !== pageSize) {
              try {
                await window.kg.invoke('kg:settings:update', {
                  contactsPerPage: settings.pageSize,
                  companiesPerPage: settings.pageSize,
                });
                setPageSize(settings.pageSize);
                window.dispatchEvent(
                  new CustomEvent('personalflow:page-size-changed', {
                    detail: {
                      key: 'companiesPerPage',
                      value: settings.pageSize,
                    },
                  })
                );
              } catch {
                logger.error('Failed to save page size setting');
              }
            }
          },
        }}
        onCreateFromSearch={onCreateFromSearch}
        createFromSearchLabel={t('accessibility.createAsNewContact')}
        noResultsMessage={t('accessibility.noResultsMatchSearch')}
        clearSearchLabel={t('accessibility.clearSearch')}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
      />

      {/* Delete Confirmation Modal */}
      {actions.deleteModalContact && (
        <ConfirmationModal
          data-testid="virtualized-contact-table-delete-modal"
          isOpen={!!actions.deleteModalContact}
          onClose={() => actions.setDeleteModalContact(null)}
          onConfirm={() => {
            if (actions.deleteModalContact) {
              actions.confirmDeleteContact(actions.deleteModalContact);
            }
          }}
          title="Delete Contact"
          message={`Are you sure you want to delete ${actions.deleteModalContact.firstName} ${actions.deleteModalContact.lastName}? This action cannot be undone.`}
          confirmText="Delete"
          variant="danger"
        />
      )}

      {/* Bulk Delete Dialog */}
      <BulkDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkDelete}
        isDeleting={bulkOps.isLoading}
        contacts={selectedContactsPreview}
      />

      {/* Bulk Add Tags Dialog */}
      <BulkAddTagsDialog
        open={bulkTagsDialogOpen}
        onOpenChange={setBulkTagsDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkUpdateTags}
        isUpdating={bulkOps.isLoading}
        availableTags={availableTags}
      />

      {/* Bulk Remove Tags Dialog */}
      <BulkRemoveTagsDialog
        open={bulkRemoveTagsDialogOpen}
        onOpenChange={setBulkRemoveTagsDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkRemoveTags}
        isUpdating={bulkOps.isLoading}
        availableTags={availableTags}
      />

      {/* Bulk Export Dialog */}
      <BulkExportDialog
        open={bulkExportDialogOpen}
        onOpenChange={setBulkExportDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkExport}
        isExporting={bulkOps.isLoading}
      />
    </div>
  );
};
