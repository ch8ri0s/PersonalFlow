// SPDX-License-Identifier: EUPL-1.2

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../hooks';
import { useToast } from '../../../hooks/app/useToast';
import { logger } from '../../../utils/logger';
import type { DisplayCompany } from '../normalizeCompany';
import {
  BulkDeleteError,
  useCompaniesTableActions,
} from './useCompaniesTableActions';

interface UseCompaniesDeleteFlowOptions {
  /** Rows currently on screen (used to remember selected rows across pages). */
  companies: DisplayCompany[];
  selectedIds: string[];
  /** Replaces the selection (used to drop deleted ids). */
  onSelectionChange: (ids: string[]) => void;
  /** Deletes one company; must throw on failure. Delete UI is hidden without it. */
  onDeleteCompany?: (companyId: string) => Promise<void>;
  /** Called once after a delete run with how many were deleted (list refresh). */
  onDeleted?: (deletedCount: number) => void | Promise<void>;
}

/**
 * Selection survives page changes, but `companies` only holds the current
 * page: remember each selected row's name so the bulk dialog can list them all.
 */
function useSelectedRowNames(
  companies: DisplayCompany[],
  selectedIds: string[],
  summarize: boolean
): Array<{ id: string; name: string }> {
  const names = useRef(new Map<string, string>());
  useEffect(() => {
    const selected = new Set(selectedIds);
    for (const company of companies) {
      if (selected.has(company.id)) names.current.set(company.id, company.name);
    }
    for (const id of names.current.keys()) {
      if (!selected.has(id)) names.current.delete(id);
    }
  }, [companies, selectedIds]);

  if (!summarize) return [];
  return selectedIds.map((id) => ({ id, name: names.current.get(id) ?? id }));
}

/**
 * Wires `useCompaniesTableActions` (single + bulk delete) to the confirmation
 * dialogs of the companies table: the dialog owns the user's decision, this
 * hook owns the awaiting, the toasts, the selection clean-up and the refresh.
 */
export function useCompaniesDeleteFlow({
  companies,
  selectedIds,
  onSelectionChange,
  onDeleteCompany,
  onDeleted,
}: UseCompaniesDeleteFlowOptions) {
  const { tCompanies } = useTranslation();
  const toast = useToast();
  const {
    deleteCompany,
    confirmDeleteCompany,
    deleteBulkCompanies,
    deleteModalCompany,
    setDeleteModalCompany,
  } = useCompaniesTableActions({ onDeleteCompany });

  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const bulkCompanies = useSelectedRowNames(companies, selectedIds, isBulkOpen);

  const refresh = useCallback(
    async (deletedCount: number) => {
      try {
        await onDeleted?.(deletedCount);
      } catch (error) {
        logger.error('Failed to refresh companies after delete', { error });
      }
    },
    [onDeleted]
  );

  const confirmSingle = useCallback(async () => {
    if (!deleteModalCompany || isDeleting) return;
    const company = deleteModalCompany;
    setIsDeleting(true);
    try {
      await confirmDeleteCompany(company);
      toast.success(tCompanies('companiesDeleted', { count: 1 }));
      onSelectionChange(selectedIds.filter((id) => id !== company.id));
      await refresh(1);
    } catch {
      // The hook already logged; keep the dialog open so the user can retry.
      toast.error(tCompanies('deleteError'));
    } finally {
      setIsDeleting(false);
    }
  }, [
    deleteModalCompany,
    isDeleting,
    confirmDeleteCompany,
    toast,
    tCompanies,
    onSelectionChange,
    selectedIds,
    refresh,
  ]);

  const confirmBulk = useCallback(async () => {
    if (isDeleting || selectedIds.length === 0) return;
    const ids = [...selectedIds];
    setIsDeleting(true);
    let deleted = ids.length;
    let failedIds: string[] = [];
    try {
      await deleteBulkCompanies(ids);
      toast.success(tCompanies('companiesDeleted', { count: ids.length }));
    } catch (error) {
      // Failed rows stay selected so the user can see and retry exactly them.
      failedIds = error instanceof BulkDeleteError ? error.failedIds : ids;
      deleted = ids.length - failedIds.length;
      toast.error(
        tCompanies('deleteBulkPartial', { count: failedIds.length, deleted })
      );
    } finally {
      setIsBulkOpen(false);
      onSelectionChange(failedIds);
      await refresh(deleted);
      setIsDeleting(false);
    }
  }, [
    isDeleting,
    selectedIds,
    deleteBulkCompanies,
    toast,
    tCompanies,
    onSelectionChange,
    refresh,
  ]);

  return {
    isDeleting,
    // Undefined when the parent gave no delete callback: UI stays hidden.
    onRowDelete: onDeleteCompany ? deleteCompany : undefined,
    onBulkDelete: onDeleteCompany ? () => setIsBulkOpen(true) : undefined,
    // single
    isSingleOpen: deleteModalCompany !== null,
    singleCompanies: deleteModalCompany ? [deleteModalCompany] : [],
    closeSingle: () => void (isDeleting || setDeleteModalCompany(null)),
    confirmSingle,
    // bulk
    isBulkOpen,
    closeBulk: () => void (isDeleting || setIsBulkOpen(false)),
    confirmBulk,
    bulkCompanies,
  };
}
