// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { RowSelectionState } from '@tanstack/react-table';
import { Contact, ContactUpdateResponse } from '../../types/contacts';
import { logger } from '../../utils/logger';
import { useNavigate } from 'react-router-dom';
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
import { useContactRowSignals } from './useContactRowSignals';
import { useTranslation, useToast, useDisplayDensity } from '../../hooks';
import {
  ROW_HEIGHT_AVATAR_COMFORTABLE,
  ROW_HEIGHT_AVATAR_COMPACT,
} from '../../ui/VirtualizedDataTable/helpers';
import { downloadExportFile } from './hooks/useBulkExportDownload';
import {
  useContactTableColumns,
  getDisplayName,
} from './useContactTableColumns';
import type { HighlightRanges } from '../../hooks/domain/useContactTextSearch';
import { useUIStore } from '../../stores/uiStore';
import { TagService } from '../../services/domain/TagService';
import { LoadingSpinner } from '../LoadingSpinner';
import { contactClient } from '../../ipc/clients';
import type { DataTableColumnDef } from '../../ui/VirtualizedDataTable/tableFeatures';
import { withRecordColumns } from '../records/useRecordColumns';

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
  /** Server-side search: receives the search box's term (see VirtualizedDataTable). */
  onSearchTermChange?: (term: string) => void;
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
  /** Callback when column sort changes (for server-side sorting) */
  onSortChange?: (
    sort: { field: string; direction: 'asc' | 'desc' } | null
  ) => void;
  /** Callback when the set of selected contact IDs changes */
  onSelectedIdsChange?: (ids: string[]) => void;
  /** Custom-field columns (typed records), placed before row actions */
  extraColumns?: DataTableColumnDef<Contact>[];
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
  onSearchTermChange,
  onBulkOperationComplete,
  highlightMap,
  totalContacts,
  serverPagination,
  onServerPaginationChange,
  onSortChange,
  onSelectedIdsChange,
  extraColumns,
}) => {
  const navigate = useNavigate();
  const { t, tContacts } = useTranslation();
  const density = useDisplayDensity();
  const estimatedRowHeight =
    density === 'compact'
      ? ROW_HEIGHT_AVATAR_COMPACT
      : ROW_HEIGHT_AVATAR_COMFORTABLE;
  const toast = useToast();
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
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

  // Lookup map for the current page's contacts, keyed by id. Row selection
  // is keyed by entity id (see `getRowId` passed to VirtualizedDataTable
  // below), so selection keys are already the contact ids we need.
  const contactsById = useMemo(() => {
    const map = new Map<string, Contact>();
    contacts.forEach((contact) => map.set(contact.id, contact));
    return map;
  }, [contacts]);

  // Get selected contact IDs — selection keys ARE the contact ids (getRowId),
  // not page-relative row indices, so no index -> id translation is needed.
  const selectedContactIds = useMemo(() => {
    return Object.keys(rowSelection).filter((id) => rowSelection[id]);
  }, [rowSelection]);

  // Get selected contacts with names for preview. Selection is cleared on
  // server page change (see effect below), so every selected id is
  // guaranteed to resolve against the current page's contacts.
  const selectedContactsPreview = useMemo(() => {
    return selectedContactIds
      .map((id) => {
        const contact = contactsById.get(id);
        if (!contact) return null;
        return { id, name: getDisplayName(contact) };
      })
      .filter(Boolean) as Array<{ id: string; name: string }>;
  }, [selectedContactIds, contactsById]);

  const selectedCount = selectedContactIds.length;

  // Notify parent when selection changes — use ref to avoid looping
  // when selectedContactIds is a new empty array each render
  const prevSelectedIdsRef = React.useRef<string[]>([]);
  useEffect(() => {
    const prev = prevSelectedIdsRef.current;
    if (
      selectedContactIds.length !== prev.length ||
      selectedContactIds.some((id, i) => id !== prev[i])
    ) {
      prevSelectedIdsRef.current = selectedContactIds;
      onSelectedIdsChange?.(selectedContactIds);
    }
  }, [selectedContactIds, onSelectedIdsChange]);

  // Clear selection
  const handleClearSelection = useCallback(() => {
    setRowSelection({});
  }, []);

  // Clear selection whenever the server-side page changes. Selection is now
  // keyed by contact id (getRowId) rather than row index, so it no longer
  // silently points at the wrong contacts after paging — but a selection
  // made on page 1 referring to ids that are no longer rendered is still
  // confusing (e.g. an empty-looking preview). Clearing on page change keeps
  // the semantics conservative and the preview lookup above always resolvable.
  const prevPageIndexRef = React.useRef(serverPagination?.pageIndex);
  useEffect(() => {
    if (prevPageIndexRef.current !== serverPagination?.pageIndex) {
      prevPageIndexRef.current = serverPagination?.pageIndex;
      setRowSelection({});
    }
  }, [serverPagination?.pageIndex]);

  // Fetch available tags when tags dialog opens
  useEffect(() => {
    if (bulkTagsDialogOpen || bulkRemoveTagsDialogOpen) {
      contactClient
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

  // Analytics — stable filters reference to prevent infinite re-render cascade
  const appliedFilters = useMemo(() => ({ tags: [], companies: [] }), []);
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage: 1,
    itemsPerPage: contacts.length,
    searchQuery: '',
    appliedFilters,
    sortField: '',
    sortDirection: 'asc',
  });

  // Navigate to graph mode centered on a tag entity
  const handleTagClick = useCallback(
    async (tagName: string) => {
      const UUID_RE =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      const openTagGraph = (centerId: string | null) => {
        setGraphCenterEntity(centerId);
        setGraphViewMode('tagLinked');
        switchToGraph();
      };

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

        // Tell the user when the graph could not be centred. Opening an
        // uncentred graph silently is indistinguishable from the feature
        // working badly, which is how this stayed broken (#743).
        if (!validId) {
          logger.warn('Tag click could not resolve a tag entity to centre on', {
            tagName,
            searchSucceeded: result.success,
          });
          toast.warning(tContacts('tagCenterUnavailable'));
        }

        openTagGraph(validId);
      } catch (error) {
        logger.error('Tag click failed to resolve tag entity', {
          tagName,
          error,
        });
        toast.warning(tContacts('tagCenterUnavailable'));
        openTagGraph(null);
      }
    },
    [switchToGraph, setGraphViewMode, setGraphCenterEntity, toast, tContacts]
  );

  // Story 11.2 scores + Story 72.1 Sensitive locks for the visible page
  const rowSignals = useContactRowSignals(contacts);

  // Get column definitions from hook
  const baseColumns = useContactTableColumns({
    navigate,
    onEditContact,
    onEnhanceContact,
    deleteContact: actions.deleteContact,
    trackContactView: analytics.trackContactView,
    trackContactAction: analytics.trackContactAction,
    onTagClick: handleTagClick,
    highlightMap,
    ...rowSignals,
  });
  const columns = useMemo(
    () => withRecordColumns(baseColumns, extraColumns),
    [baseColumns, extraColumns]
  );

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
        onSearchTermChange={onSearchTermChange}
        virtualized={false}
        estimatedRowHeight={estimatedRowHeight}
        serverRowCount={totalContacts}
        serverPagination={serverPagination}
        onServerPaginationChange={onServerPaginationChange}
        onSortChange={onSortChange}
        overscan={5}
        pageSize={serverPagination?.pageSize ?? 20}
        showColumnStats={false}
        showFooterStats={true}
        columnCalculations={columnCalculations}
        onCalculationChange={(columnId, calculationType) => {
          setColumnCalculations((prev) => ({
            ...prev,
            [columnId]: calculationType,
          }));
        }}
        persistentSettings={{ key: 'contact-table' }}
        onCreateFromSearch={onCreateFromSearch}
        createFromSearchLabel={t('accessibility.createAsNewContact')}
        noResultsMessage={t('accessibility.noResultsMatchSearch')}
        clearSearchLabel={t('accessibility.clearSearch')}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        getRowId={(contact) => contact.id}
      />

      {/* Delete Confirmation Modal */}
      {actions.deleteModalContact && (
        <ConfirmationModal
          data-testid="virtualized-contact-table-delete-modal"
          isOpen={!!actions.deleteModalContact}
          onClose={() => actions.setDeleteModalContact(null)}
          onConfirm={() => {
            if (actions.deleteModalContact) {
              // A failed delete is reported by the page (toast) and keeps
              // this dialog open; nothing more to do with the rejection.
              actions
                .confirmDeleteContact(actions.deleteModalContact)
                .catch(() => undefined);
            }
          }}
          title={tContacts('deleteModalTitle')}
          message={tContacts('deleteConfirmation', {
            name: `${actions.deleteModalContact.firstName} ${actions.deleteModalContact.lastName}`,
          })}
          confirmText={t('common.delete')}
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
