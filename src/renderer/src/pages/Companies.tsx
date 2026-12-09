// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback } from 'react';
import { VirtualizedCompaniesTable } from '../components/CompaniesTable';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  ScrollArea,
} from '../ui';
import { AlertTriangle, Building2, Loader2, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '../hooks';
import { logger } from '../utils/logger';
import { PageHeader } from '../components/molecules/PageHeader';
import { TableCard } from '../components/organisms/TableCard';
import { useCompaniesLogic } from './companies/useCompaniesLogic';
import { CompanyModal } from '../components/CompanyModal';
import { useUIStore } from '../stores/uiStore';

const Companies: React.FC = () => {
  const { tCompanies, tCommon, tAccessibility } = useTranslation();

  // Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isOrphanDialogOpen, setIsOrphanDialogOpen] = useState(false);

  // Use unified companies logic hook (aligned with useContactsLogic pattern)
  const companiesLogic = useCompaniesLogic();
  const {
    companies,
    loading,
    error,
    refetch,
    totalCompanies,
    pagination,
    setPagination,
    orphanScan,
    isScanning,
    isDeletingOrphans,
    scanForOrphans,
    deleteOrphans,
    clearOrphanScan,
    deleteCompany,
    clearCache,
  } = companiesLogic;

  // Sort change handler — updates Zustand store and resets to page 1
  const handleSortChange = useCallback(
    (sort: { field: string; direction: 'asc' | 'desc' } | null) => {
      useUIStore.getState().setPaginationFor('companies', {
        pageIndex: 0,
        pageSize: pagination.pageSize,
        sort,
      });
    },
    [pagination.pageSize]
  );

  // Handle company creation success
  const handleCreateSuccess = useCallback(() => {
    logger.debug('Company created successfully, refreshing list');
    refetch();
  }, [refetch]);

  // After a row/bulk delete: drop cached pages, then refetch (as deleteOrphans)
  // If that emptied the last page, step back so the user never sees a blank page.
  const handleDeleted = useCallback(
    async (deletedCount: number) => {
      const lastPage = Math.max(
        0,
        Math.ceil((totalCompanies - deletedCount) / pagination.pageSize) - 1
      );
      if (pagination.pageIndex > lastPage) {
        setPagination({ pageIndex: lastPage, pageSize: pagination.pageSize });
      }
      clearCache();
      await refetch();
    },
    [clearCache, refetch, totalCompanies, pagination, setPagination]
  );

  // Handle "Delete Orphans" button click — scan first, then show dialog
  const handleDeleteOrphansClick = useCallback(async () => {
    await scanForOrphans();
    setIsOrphanDialogOpen(true);
  }, [scanForOrphans]);

  // Handle orphan deletion confirmation
  const handleConfirmDeleteOrphans = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      const deleted = await deleteOrphans();
      if (deleted > 0) {
        logger.debug('Orphan companies deleted', { deleted });
      }
      setIsOrphanDialogOpen(false);
    },
    [deleteOrphans]
  );

  // Handle dialog close
  const handleOrphanDialogChange = useCallback(
    (open: boolean) => {
      setIsOrphanDialogOpen(open);
      if (!open) clearOrphanScan();
    },
    [clearOrphanScan]
  );

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto" data-testid="page-companies">
      <PageHeader
        title={`${tCompanies('tableTitle')} · ${totalCompanies}`}
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={handleDeleteOrphansClick}
              disabled={isScanning}
              className="h-9 px-4"
              data-testid="page-companies-delete-orphans-button"
            >
              {isScanning ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4 mr-2" />
              )}
              {isScanning
                ? tCompanies('deleteOrphansScanning')
                : tCompanies('deleteOrphans')}
            </Button>
            <Button
              onClick={() => setIsCreateModalOpen(true)}
              className="h-9 px-4 btn-action"
              data-testid="page-companies-create-button"
            >
              <Plus className="h-4 w-4 mr-2" />
              {tCommon('create')}
            </Button>
          </div>
        }
        data-testid="page-companies-header"
      />

      <CompanyModal
        open={isCreateModalOpen}
        onOpenChange={setIsCreateModalOpen}
        onSuccess={handleCreateSuccess}
      />

      {/* Delete Orphans Confirmation Dialog */}
      <AlertDialog
        open={isOrphanDialogOpen}
        onOpenChange={handleOrphanDialogChange}
      >
        <AlertDialogContent
          data-testid="delete-orphans-dialog"
          className="max-w-md"
        >
          <AlertDialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <AlertDialogTitle data-testid="delete-orphans-title">
                {orphanScan && orphanScan.count > 0
                  ? tCompanies('deleteOrphansConfirmTitle', {
                      count: orphanScan.count,
                    })
                  : tCompanies('deleteOrphans')}
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription
              className="pt-2"
              data-testid="delete-orphans-description"
            >
              {orphanScan && orphanScan.count > 0
                ? tCompanies('deleteOrphansConfirmDescription')
                : tCompanies('deleteOrphansNoneFound')}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {/* Orphan company preview list */}
          {orphanScan?.companies && orphanScan.companies.length > 0 && (
            <div
              className="my-2 overflow-hidden"
              data-testid="delete-orphans-preview"
            >
              <ScrollArea className="max-h-[200px] rounded-md border bg-muted/30 p-2">
                <ul className="space-y-1 overflow-hidden">
                  {orphanScan.companies.map((company) => (
                    <li
                      key={company.id}
                      className="flex items-center gap-2 text-sm text-muted-foreground min-w-0"
                    >
                      <Building2 className="h-3 w-3 flex-shrink-0" />
                      <span className="truncate">{company.name}</span>
                    </li>
                  ))}
                  {orphanScan.count > orphanScan.companies.length && (
                    <li className="text-sm text-muted-foreground italic pt-1">
                      {tCompanies('deleteOrphansAndMore', {
                        count: orphanScan.count - orphanScan.companies.length,
                      })}
                    </li>
                  )}
                </ul>
              </ScrollArea>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isDeletingOrphans}
              data-testid="delete-orphans-cancel"
            >
              {tCommon('cancel')}
            </AlertDialogCancel>
            {orphanScan && orphanScan.count > 0 && (
              <AlertDialogAction
                onClick={handleConfirmDeleteOrphans}
                disabled={isDeletingOrphans}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                data-testid="delete-orphans-confirm"
              >
                {isDeletingOrphans ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {tCommon('deleting')}
                  </>
                ) : (
                  tCommon('delete')
                )}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TableCard
        title=""
        elevation="sm"
        aria-label={tAccessibility('companiesTable')}
        contentId="companies-table"
        data-testid="page-companies-table-card"
      >
        <VirtualizedCompaniesTable
          companies={companies}
          isLoading={loading}
          error={error}
          onRetry={refetch}
          onDeleteCompany={deleteCompany}
          onDeleted={handleDeleted}
          totalCompanies={totalCompanies}
          serverPagination={pagination}
          onServerPaginationChange={setPagination}
          onSortChange={handleSortChange}
          data-testid="page-companies-table"
        />
      </TableCard>
    </div>
  );
};

export default Companies;
