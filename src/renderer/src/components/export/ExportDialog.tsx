// SPDX-License-Identifier: EUPL-1.2
/**
 * ExportDialog Component
 * Story 6-7: Export Contact Graph
 *
 * Dialog for exporting contacts to vCard or CSV formats with field selection,
 * progress indicator, and success confirmation.
 */
import React, { useCallback, useEffect } from 'react';
import { Download } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { useExport } from '../../hooks/export/useExport';
import {
  FormView,
  ProgressView,
  SuccessView,
  ErrorView,
} from './ExportDialogViews';

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactIds: string[];
  /** Total contact count to display when exporting all (contactIds is empty) */
  totalContacts?: number;
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onOpenChange,
  contactIds,
  totalContacts,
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

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      reset();
    }
  }, [open, reset]);

  const handleExport = useCallback(() => {
    exportContacts(contactIds);
  }, [contactIds, exportContacts]);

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

  const handleClose = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  // Effective count: specific selection or total contacts
  const displayCount =
    contactIds.length > 0 ? contactIds.length : (totalContacts ?? 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="export-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" aria-hidden="true" />
            {t('export.title', { defaultValue: 'Export Contacts' })}
          </DialogTitle>
          <DialogDescription>
            {t('export.description', {
              count: displayCount,
              defaultValue: `Export ${displayCount} contact(s) to a file.`,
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
            contactCount={displayCount}
            onExport={handleExport}
            onCancel={handleClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ExportDialog;
