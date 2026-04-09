// SPDX-License-Identifier: EUPL-1.2
/**
 * ExportDialog Component
 * Story 6-7: Export Contact Graph
 * Story 10.2: Adds scope selector (All / Current Filter / Selected) for CSV export.
 *
 * Dialog for exporting contacts to vCard or CSV formats with field selection,
 * scope selection, progress indicator, and success confirmation.
 */
import React, { useCallback, useEffect, useMemo } from 'react';
import { Download } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { useExport, type ExportFormat } from '../../hooks/export/useExport';
import {
  FormView,
  ProgressView,
  SuccessView,
  ErrorView,
} from './ExportDialogViews';
import {
  useExportScope,
  EXPORT_MAX_CONTACTS,
  type ExportScope,
} from './useExportScope';

export { EXPORT_MAX_CONTACTS, type ExportScope };

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Currently selected contact IDs (e.g. checkbox selection in table).
   * Empty array means no selection — "Selected" scope is disabled.
   */
  selectedContactIds?: string[];
  /** Total contacts in the database (for "All" scope count display). */
  allContactsCount?: number;
  /**
   * Count of contacts in the active filter (for "Current Filter" scope display).
   * Undefined means no active filter — "Current Filter" scope is hidden.
   */
  filteredContactsCount?: number;
  /**
   * Resolves a scope to a concrete list of contact IDs at export time.
   * Called when the user clicks Export. Required for the dialog to function.
   */
  resolveContactIds?: (scope: ExportScope) => Promise<string[]>;
  /** Initial export format (default: 'vcard'). Set to 'csv' when opened from Export CSV action. */
  initialFormat?: ExportFormat;
  /**
   * Inline hint rendered under the "Current Filter" scope option. Used to
   * surface known filter limitations (e.g. company-filter dropdown is not
   * applied to the exported set). Story 10.2 P5.
   */
  filteredScopeHint?: string | null;
  /**
   * @deprecated Use selectedContactIds instead. Kept for backward compatibility.
   */
  contactIds?: string[];
  /**
   * @deprecated Use allContactsCount instead. Kept for backward compatibility.
   */
  totalContacts?: number;
}

const EMPTY_IDS: string[] = [];

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onOpenChange,
  selectedContactIds,
  allContactsCount,
  filteredContactsCount,
  resolveContactIds,
  initialFormat,
  filteredScopeHint,
  contactIds: legacyContactIds,
  totalContacts: legacyTotalContacts,
}) => {
  const { t } = useTranslation();
  const {
    format,
    setFormat,
    availableFields,
    selectedFields,
    setSelectedFields,
    isLoading,
    progress,
    error,
    result,
    exportContacts,
    reset,
  } = useExport();

  // Backward-compat mapping of legacy props; memoize array for stable deps.
  const effectiveSelectedIds = useMemo(
    () => selectedContactIds ?? legacyContactIds ?? EMPTY_IDS,
    [selectedContactIds, legacyContactIds]
  );
  const effectiveAllCount = allContactsCount ?? legacyTotalContacts;

  const {
    scope,
    setScope,
    scopeCount,
    scopeError,
    isOverLimit,
    isEmpty,
    hasSelection,
    hasFilter,
    hasAll,
    resolveIds,
  } = useExportScope({
    open,
    selectedContactIds: effectiveSelectedIds,
    allContactsCount: effectiveAllCount,
    filteredContactsCount,
    resolveContactIds,
  });

  // Reset export-side state + initial format when dialog opens.
  // Depend on `initialFormat` as well so a parent switching the dialog intent
  // (e.g. vcard → csv) without closing re-applies the format. `reset` and
  // `setFormat` come from useExport and are stable refs. Story 10.2 P7.
  useEffect(() => {
    if (open) {
      reset();
      if (initialFormat) {
        setFormat(initialFormat);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFormat]);

  const handleExport = useCallback(async () => {
    const ids = await resolveIds();
    if (ids === null) return;
    exportContacts(ids);
  }, [resolveIds, exportContacts]);

  const handleFieldToggle = useCallback(
    (fieldKey: string) => {
      setSelectedFields(
        selectedFields.includes(fieldKey)
          ? selectedFields.filter((f) => f !== fieldKey)
          : [...selectedFields, fieldKey]
      );
    },
    [selectedFields, setSelectedFields]
  );

  const handleSelectAllFields = useCallback(() => {
    if (selectedFields.length === availableFields.length) {
      setSelectedFields([]);
    } else {
      setSelectedFields(availableFields.map((f) => f.key));
    }
  }, [availableFields, selectedFields, setSelectedFields]);

  // Prevent dialog dismissal (Escape, outside click, Cancel button) while an
  // export is in flight — the user cannot cancel the underlying file write,
  // so closing the dialog would leave the export running with no feedback.
  // Story 10.2 P4.
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && isLoading) return;
      onOpenChange(next);
    },
    [isLoading, onOpenChange]
  );
  const handleClose = useCallback(
    () => handleOpenChange(false),
    [handleOpenChange]
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" aria-hidden="true" />
            {t('export.title', { defaultValue: 'Export Contacts' })}
          </DialogTitle>
          <DialogDescription>
            {t('export.description', {
              count: scopeCount,
              defaultValue: `Export ${scopeCount} contact(s) to a file.`,
            })}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <SuccessView
            count={result.count}
            path={result.path}
            format={format}
            onClose={handleClose}
          />
        ) : error ? (
          <ErrorView
            error={error}
            onRetry={handleExport}
            onClose={handleClose}
          />
        ) : isLoading ? (
          <ProgressView progress={progress} />
        ) : (
          <FormView
            format={format}
            onFormatChange={setFormat}
            availableFields={availableFields}
            selectedFields={selectedFields}
            onFieldToggle={handleFieldToggle}
            onSelectAllFields={handleSelectAllFields}
            contactCount={scopeCount}
            onExport={handleExport}
            onCancel={handleClose}
            scope={scope}
            onScopeChange={setScope}
            scopeAvailability={{
              all: hasAll,
              filtered: hasFilter,
              selected: hasSelection,
            }}
            scopeCounts={{
              all: effectiveAllCount ?? 0,
              filtered: filteredContactsCount ?? 0,
              selected: effectiveSelectedIds.length,
            }}
            scopeError={scopeError}
            isOverLimit={isOverLimit}
            isEmpty={isEmpty}
            maxContacts={EXPORT_MAX_CONTACTS}
            filteredScopeHint={filteredScopeHint}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ExportDialog;
