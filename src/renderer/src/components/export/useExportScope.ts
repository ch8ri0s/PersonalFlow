// SPDX-License-Identifier: EUPL-1.2
/**
 * useExportScope — State + resolver logic for the ExportDialog scope selector.
 * Story 10.2: Extracted from ExportDialog to satisfy max-lines-per-function rule.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../../hooks';

/** Maximum contacts that can be exported in a single operation. Matches exportToCsvSchema.max(10000). */
export const EXPORT_MAX_CONTACTS = 10000;

/** Scope of contacts to export. */
export type ExportScope = 'all' | 'filtered' | 'selected';

export interface UseExportScopeOptions {
  open: boolean;
  selectedContactIds: string[];
  allContactsCount: number | undefined;
  filteredContactsCount: number | undefined;
  resolveContactIds?: (scope: ExportScope) => Promise<string[]>;
}

export interface UseExportScopeReturn {
  scope: ExportScope;
  setScope: (s: ExportScope) => void;
  scopeCount: number;
  scopeError: string | null;
  setScopeError: (e: string | null) => void;
  isOverLimit: boolean;
  isEmpty: boolean;
  hasSelection: boolean;
  hasFilter: boolean;
  hasAll: boolean;
  /** Resolve the current scope to concrete contact IDs. Handles validation + error reporting. */
  resolveIds: () => Promise<string[] | null>;
}

/**
 * Manages scope state for the export dialog: tracks which scope the user has
 * chosen (all / filtered / selected), computes counts and limit-breach state,
 * and provides a single async resolver that validates before returning IDs.
 */
export function useExportScope(
  opts: UseExportScopeOptions
): UseExportScopeReturn {
  const {
    open,
    selectedContactIds,
    allContactsCount,
    filteredContactsCount,
    resolveContactIds,
  } = opts;
  const { t } = useTranslation();

  const hasSelection = selectedContactIds.length > 0;
  // A filter is "available" only when it has at least one matching contact.
  // Treating an empty filter as available would auto-select a zero-count scope
  // and leave the user with a silently-disabled Export button. Story 10.2 P3.
  const hasFilter =
    filteredContactsCount !== undefined && filteredContactsCount > 0;
  const hasAll = allContactsCount !== undefined && allContactsCount > 0;

  const [scope, setScope] = useState<ExportScope>('all');
  const [scopeError, setScopeError] = useState<string | null>(null);

  // Reset scope + error when the dialog transitions to open.
  // We derive the initial scope *inside* the effect using refs so we always see
  // the current availability at the moment `open` flips to true, not a stale
  // closure captured at hook instantiation. Story 10.2 P2.
  const hasSelectionRef = useRef(hasSelection);
  const hasFilterRef = useRef(hasFilter);
  const hasAllRef = useRef(hasAll);
  hasSelectionRef.current = hasSelection;
  hasFilterRef.current = hasFilter;
  hasAllRef.current = hasAll;

  useEffect(() => {
    if (open) {
      const nextScope: ExportScope = hasSelectionRef.current
        ? 'selected'
        : hasFilterRef.current
          ? 'filtered'
          : hasAllRef.current
            ? 'all'
            : 'all';
      setScope(nextScope);
      setScopeError(null);
    }
  }, [open]);

  const scopeCount = useMemo(() => {
    if (scope === 'selected') return selectedContactIds.length;
    if (scope === 'filtered') return filteredContactsCount ?? 0;
    return allContactsCount ?? 0;
  }, [
    scope,
    selectedContactIds.length,
    filteredContactsCount,
    allContactsCount,
  ]);

  const isOverLimit = scopeCount > EXPORT_MAX_CONTACTS;
  const isEmpty = scopeCount === 0;

  const resolveIds = useCallback(async (): Promise<string[] | null> => {
    setScopeError(null);

    if (isEmpty) {
      setScopeError(
        t('export.error.noContacts', {
          defaultValue: 'No contacts to export.',
        })
      );
      return null;
    }
    if (isOverLimit) {
      setScopeError(
        t('export.error.tooMany', {
          max: EXPORT_MAX_CONTACTS,
          count: scopeCount,
          defaultValue: `Cannot export ${scopeCount} contacts. Maximum is ${EXPORT_MAX_CONTACTS} per export.`,
        })
      );
      return null;
    }

    let ids: string[];
    if (resolveContactIds) {
      try {
        ids = await resolveContactIds(scope);
      } catch (err) {
        setScopeError(
          err instanceof Error ? err.message : 'Failed to resolve contacts'
        );
        return null;
      }
    } else {
      ids = selectedContactIds;
    }

    if (ids.length === 0) {
      setScopeError(
        t('export.error.noContacts', {
          defaultValue: 'No contacts to export.',
        })
      );
      return null;
    }
    if (ids.length > EXPORT_MAX_CONTACTS) {
      setScopeError(
        t('export.error.tooMany', {
          max: EXPORT_MAX_CONTACTS,
          count: ids.length,
          defaultValue: `Cannot export ${ids.length} contacts. Maximum is ${EXPORT_MAX_CONTACTS} per export.`,
        })
      );
      return null;
    }

    return ids;
  }, [
    isEmpty,
    isOverLimit,
    scopeCount,
    resolveContactIds,
    scope,
    selectedContactIds,
    t,
  ]);

  return {
    scope,
    setScope,
    scopeCount,
    scopeError,
    setScopeError,
    isOverLimit,
    isEmpty,
    hasSelection,
    hasFilter,
    hasAll,
    resolveIds,
  };
}
