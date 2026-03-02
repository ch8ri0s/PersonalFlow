// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkExportDialog Component
 * Story 1.13: Bulk Operations on Contacts
 *
 * Dialog for exporting multiple contacts to various formats.
 */

import React, { useState, useCallback, useEffect } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileJson,
  FileText,
  Loader2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  RadioGroup,
  RadioGroupItem,
  Label,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';

export type ExportFormat = 'csv' | 'json' | 'vcard';

export interface BulkExportDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Number of contacts to export */
  count: number;
  /** Callback when export is confirmed */
  onConfirm: (format: ExportFormat) => void;
  /** Whether the export operation is in progress */
  isExporting?: boolean;
}

const formatIcons: Record<ExportFormat, React.ReactNode> = {
  csv: <FileSpreadsheet className="h-5 w-5" />,
  json: <FileJson className="h-5 w-5" />,
  vcard: <FileText className="h-5 w-5" />,
};

const formatDescriptions: Record<ExportFormat, string> = {
  csv: 'Comma-separated values, compatible with Excel and Google Sheets',
  json: 'JSON format, useful for developers and data processing',
  vcard: 'vCard format, compatible with most contact applications',
};

export const BulkExportDialog: React.FC<BulkExportDialogProps> = ({
  open,
  onOpenChange,
  count,
  onConfirm,
  isExporting = false,
}) => {
  const { tContacts, tCommon } = useTranslation();
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('csv');

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      setSelectedFormat('csv');
    }
  }, [open]);

  const handleConfirm = useCallback(() => {
    onConfirm(selectedFormat);
  }, [selectedFormat, onConfirm]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="bulk-export-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" />
            {tContacts('bulkActions.exportTitle') || 'Export Contacts'}
          </DialogTitle>
          <DialogDescription>
            {tContacts('bulkActions.exportDescription', { count }) ||
              `Export ${count} selected contacts to a file.`}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <Label className="mb-3 block">
            {tContacts('bulkActions.selectFormat') || 'Select export format'}
          </Label>
          <RadioGroup
            value={selectedFormat}
            onValueChange={(value: string) =>
              setSelectedFormat(value as ExportFormat)
            }
            className="space-y-3"
            data-testid="export-format-selector"
          >
            {(['csv', 'json', 'vcard'] as ExportFormat[]).map((format) => (
              <div
                key={format}
                className={cn(
                  'flex items-start space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                  selectedFormat === format
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50'
                )}
                onClick={() => setSelectedFormat(format)}
              >
                <RadioGroupItem value={format} id={`format-${format}`} />
                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    {formatIcons[format]}
                    <Label
                      htmlFor={`format-${format}`}
                      className="cursor-pointer font-medium"
                    >
                      {format.toUpperCase()}
                    </Label>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {tContacts(
                      `bulkActions.export${format.charAt(0).toUpperCase() + format.slice(1)}Description`
                    ) || formatDescriptions[format]}
                  </p>
                </div>
              </div>
            ))}
          </RadioGroup>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isExporting}
            data-testid="bulk-export-cancel"
          >
            {tCommon('cancel') || 'Cancel'}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isExporting}
            data-testid="bulk-export-confirm"
          >
            {isExporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tContacts('bulkActions.exporting') || 'Exporting...'}
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                {tContacts('bulkActions.exportConfirm') ||
                  `Export ${count} contacts`}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default BulkExportDialog;
