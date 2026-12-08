// SPDX-License-Identifier: EUPL-1.2

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../hooks';
import { useToast } from '../../../hooks/app/useToast';
import { logger } from '../../../utils/logger';
import type { DisplayCompany } from '../normalizeCompany';
import { useCompaniesTableActions } from './useCompaniesTableActions';

interface UseCompaniesDeleteFlowOptions {
  /** Rows currently on screen (used to remember selected rows across pages). */
  companies: DisplayCompany[];
  selectedIds: string[];
  /** Replaces the selection (used to drop deleted ids). */
  onSelectionChange: (ids: string[]) => void;
  /** Deletes one company; must throw on failure. Delete UI is hidden without it. */
  onDeleteCompany?: (companyId: string) => Promise<void>;
  /** Called once after a delete run so the list can refresh. */
  onDeleted?: () => void | Promise<void>;
}

interface SelectedInfo {
  name: string;
  contactCount: number;
}

const contactCountOf = (
  company: Pick<DisplayCompany, 'contactCount' | 'contact_count'>
): number => company.contactCount ?? company.contact_count ?? 0;

/**
 * Selection survives page changes, but `companies` only holds the current
 * page: remember each selected row so the bulk dialog can name them all.
 */
function useSelectedRowInfo(
  companies: DisplayCompany[],
  selectedIds: string[],
  summarize: boolean
): { companies: Array<{ id: string; name: string }>; contactCount: number } {
  const info = useRef(new Map<string, SelectedInfo>());
  useEffect(() => {
    const selected = new Set(selectedIds);
    for (const company of companies) {
      if (selected.has(company.id)) {
        info.current.set(company.id, {
          name: company.name,
          contactCount: contactCountOf(company),
        });
      }
    }
    for (const id of info.current.keys()) {
      if (!selected.has(id)) info.current.delete(id);
    }
  }, [companies, selectedIds]);

  if (!summarize) return { companies: [], contactCount: 0 };
  const rows = selectedIds.map((id) => info.current.get(id));
  return {
    companies: rows.map((row, i) => ({
      id: selectedIds[i],
      name: row?.name ?? selectedIds[i],
    })),
    contactCount: rows.reduce((sum, row) => sum + (row?.contactCount ?? 0), 0),
  };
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

  const bulk = useSelectedRowInfo(companies, selectedIds, isBulkOpen);

  const refresh = useCallback(async () => {
    try {
      await onDeleted?.();
    } catch (error) {
      logger.error('Failed to refresh companies after delete', { error });
    }
  }, [onDeleted]);

  const confirmSingle = useCallback(async () => {
    if (!deleteModalCompany || isDeleting) return;
    const company = deleteModalCompany;
    setIsDeleting(true);
    try {
      await confirmDeleteCompany(company);
      toast.success(tCompanies('companiesDeleted', { count: 1 }));
      onSelectionChange(selectedIds.filter((id) => id !== company.id));
      await refresh();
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
    try {
      await deleteBulkCompanies(ids);
      toast.success(tCompanies('companiesDeleted', { count: ids.length }));
      setIsBulkOpen(false);
    } catch {
      // Partial failure: some rows may be gone, so refresh either way.
      toast.error(tCompanies('deleteBulkFailed'));
      setIsBulkOpen(false);
    } finally {
      onSelectionChange([]);
      await refresh();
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
    singleContactCount: deleteModalCompany
      ? contactCountOf(deleteModalCompany)
      : 0,
    closeSingle: () => {
      if (!isDeleting) setDeleteModalCompany(null);
    },
    confirmSingle,
    // bulk
    isBulkOpen,
    closeBulk: () => {
      if (!isDeleting) setIsBulkOpen(false);
    },
    confirmBulk,
    bulkCompanies: bulk.companies,
    bulkContactCount: bulk.contactCount,
  };
}
