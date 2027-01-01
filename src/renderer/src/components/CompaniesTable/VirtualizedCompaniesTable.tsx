// SPDX-License-Identifier: EUPL-1.2
import React, {
  useCallback,
  useMemo,
  useState,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { useNavigate } from 'react-router-dom';

import { VirtualizedDataTable } from '../../ui';
import ContactsModal from '../ContactsModal';
import { ManualMergeDialog } from '../DuplicateManagement';
import {
  ROW_HEIGHT_COMFORTABLE,
  ROW_HEIGHT_COMPACT,
} from '../../ui/VirtualizedDataTable/helpers';
import { useTranslation, useDisplayDensity } from '../../hooks';
import { Company as EntityCompany } from '../../types';

import { useCompaniesTableAnalytics } from './hooks/useCompaniesTableAnalytics';
import { normalizeCompany, type DisplayCompany } from './normalizeCompany';
import { toggleSelectionId } from './selection';
import { useCompaniesTableColumns } from './useCompaniesTableColumns';
import { useSensitiveIds } from '../../hooks/domain/useSensitiveIds';
import {
  CompaniesTableLoading,
  CompaniesTableError,
} from './CompaniesTableStates';
import { SelectedActionsBar } from './SelectedActionsBar';
import { CompaniesDeleteDialogs } from './CompaniesDeleteDialogs';
import { useCompaniesDeleteFlow } from './hooks/useCompaniesDeleteFlow';

interface VirtualizedCompaniesTableProps {
  companies?: EntityCompany[] | DisplayCompany[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /**
   * Deletes one company (must throw on failure). Enables the row "Delete"
   * action and the bulk "Delete selected" button with their confirmations.
   */
  onDeleteCompany?: (companyId: string) => Promise<void>;
  /** Called once after a delete run so the parent can refresh the list. */
  onDeleted?: (deletedCount: number) => void | Promise<void>;
  /** Total companies from server (enables server-side pagination) */
  totalCompanies?: number;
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
}

interface CompaniesTableRef {
  refreshData: () => void;
}

export const VirtualizedCompaniesTable = forwardRef<
  CompaniesTableRef,
  VirtualizedCompaniesTableProps
>(
  (
    {
      companies: propCompanies,
      isLoading: propLoading,
      error: propError,
      onRetry,
      onDeleteCompany,
      onDeleted,
      totalCompanies,
      serverPagination,
      onServerPaginationChange,
      onSortChange,
    },
    ref
  ) => {
    const navigate = useNavigate();
    const { tCompanies, tContacts } = useTranslation();
    const density = useDisplayDensity();
    const estimatedRowHeight =
      density === 'compact' ? ROW_HEIGHT_COMPACT : ROW_HEIGHT_COMFORTABLE;

    // Normalize prop data via useMemo — no internal state copy
    const companies = useMemo<DisplayCompany[]>(
      () => (propCompanies ? propCompanies.map(normalizeCompany) : []),
      [propCompanies]
    );
    const loading = propLoading ?? false;
    const error = propError ?? null;

    // Modal state
    const [selectedCompany, setSelectedCompany] = useState<{
      id: string;
      name: string;
    } | null>(null);
    const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);

    // Row selection for bulk actions (manual merge of exactly 2 companies)
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [showMergeDialog, setShowMergeDialog] = useState(false);
    const canMergeSelection = selectedIds.length === 2;

    const toggleRowSelection = useCallback((companyId: string) => {
      setSelectedIds((prev) => toggleSelectionId(prev, companyId));
    }, []);
    const clearSelection = useCallback(() => setSelectedIds([]), []);

    const handleNavigate = useCallback(
      (companyId: string) => navigate(`/companies/${companyId}`),
      [navigate]
    );
    const handleViewContacts = useCallback(
      (company: { id: string; name: string }) => {
        setSelectedCompany(company);
        setIsContactsModalOpen(true);
      },
      []
    );

    const del = useCompaniesDeleteFlow({
      companies,
      selectedIds,
      onSelectionChange: setSelectedIds,
      onDeleteCompany,
      onDeleted,
    });

    // Expose refresh function via ref — calls parent's onRetry if available
    useImperativeHandle(ref, () => ({
      refreshData: () => {
        if (onRetry) onRetry();
      },
    }));

    // Analytics tracking
    useCompaniesTableAnalytics({
      companies,
      currentPage: 1,
      itemsPerPage: serverPagination?.pageSize ?? 20,
      searchQuery: '',
      appliedFilters: {},
      sortField: 'contact_count',
      sortDirection: 'desc',
    });

    // Define columns for VirtualizedDataTable
    const columns = useCompaniesTableColumns({
      selectedIds,
      onToggleSelection: toggleRowSelection,
      onNavigate: handleNavigate,
      onViewContacts: handleViewContacts,
      onDelete: del.onRowDelete,
      tCompanies,
      tContacts,
      // Story 72.1: lock beside the name of companies private from AI assistants
      sensitiveIds: useSensitiveIds(
        companies.map((c) => c.id),
        'company'
      ),
    });

    if (loading) {
      return <CompaniesTableLoading />;
    }

    if (error) {
      return <CompaniesTableError error={error} onRetry={onRetry} />;
    }

    return (
      <div
        className="space-y-4"
        data-testid="virtualized-companies-table-container"
      >
        {selectedIds.length > 0 && (
          <SelectedActionsBar
            selectedCount={selectedIds.length}
            canMerge={canMergeSelection}
            onMerge={() => setShowMergeDialog(true)}
            onClear={clearSelection}
            onDelete={del.onBulkDelete}
            tCompanies={tCompanies}
          />
        )}

        <VirtualizedDataTable
          columns={columns}
          data={companies}
          // By id, not index: an open row menu must follow its company when a
          // refresh adds or removes rows above it.
          getRowId={(company) => company.id}
          searchColumn="name"
          searchPlaceholder={tCompanies('searchCompanies')}
          pagination={true}
          pageSize={serverPagination?.pageSize ?? 20}
          emptyMessage={tCompanies('noCompaniesFound')}
          virtualized={false}
          estimatedRowHeight={estimatedRowHeight}
          serverRowCount={totalCompanies}
          serverPagination={serverPagination}
          onServerPaginationChange={onServerPaginationChange}
          onSortChange={onSortChange}
          persistentSettings={{ key: 'company-table' }}
        />

        {/* Manual Merge Dialog (exactly two selected companies) */}
        <ManualMergeDialog
          open={showMergeDialog && canMergeSelection}
          entityIds={selectedIds}
          entityType="Company"
          onClose={() => setShowMergeDialog(false)}
          onMerged={() => {
            clearSelection();
            if (onRetry) onRetry();
          }}
          onUndone={() => onRetry?.()}
        />

        <CompaniesDeleteDialogs del={del} />

        {/* Contacts Modal */}
        {selectedCompany && (
          <ContactsModal
            isOpen={isContactsModalOpen}
            onClose={() => {
              setIsContactsModalOpen(false);
              setSelectedCompany(null);
            }}
            companyId={selectedCompany.id}
            companyName={selectedCompany.name}
          />
        )}
      </div>
    );
  }
);

VirtualizedCompaniesTable.displayName = 'VirtualizedCompaniesTable';

export default VirtualizedCompaniesTable;
