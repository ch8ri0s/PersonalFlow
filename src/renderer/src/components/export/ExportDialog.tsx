// SPDX-License-Identifier: EUPL-1.2
/**
 * ExportDialog Component
 * Story 6-7: Export Contact Graph
 *
 * Dialog for exporting contacts to vCard or CSV formats with field selection,
 * progress indicator, and success confirmation.
 */
import React, { useCallback, useEffect, useMemo } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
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
  Checkbox,
  Progress,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { useExport, type ExportFormat, type ExportableField } from '../../hooks/export/useExport';
import { cn } from '../../utils/cn';

export interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactIds: string[];
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onOpenChange,
  contactIds,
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
              count: contactIds.length,
              defaultValue: `Export ${contactIds.length} contact(s) to a file.`,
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
          <ErrorView error={error} onRetry={handleExport} onClose={handleClose} />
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
            contactCount={contactIds.length}
            onExport={handleExport}
            onCancel={handleClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

// ==================== Sub-components ====================

interface FormViewProps {
  format: ExportFormat;
  onFormatChange: (f: ExportFormat) => void;
  availableFields: ExportableField[];
  selectedFields: string[];
  onFieldToggle: (key: string) => void;
  onSelectAllFields: () => void;
  contactCount: number;
  onExport: () => void;
  onCancel: () => void;
}

const FormView: React.FC<FormViewProps> = ({
  format,
  onFormatChange,
  availableFields,
  selectedFields,
  onFieldToggle,
  onSelectAllFields,
  contactCount,
  onExport,
  onCancel,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="space-y-4 py-2">
        <div>
          <Label className="mb-2 block font-medium">
            {t('export.formatLabel', { defaultValue: 'Export Format' })}
          </Label>
          <RadioGroup
            value={format}
            onValueChange={(v: string) => onFormatChange(v as ExportFormat)}
            className="space-y-2"
            data-testid="export-format-selector"
          >
            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                format === 'vcard' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
              )}
              onClick={() => onFormatChange('vcard')}
            >
              <RadioGroupItem value="vcard" id="format-vcard" />
              <FileText className="h-5 w-5" aria-hidden="true" />
              <div>
                <Label htmlFor="format-vcard" className="cursor-pointer font-medium">
                  {t('export.vcard', { defaultValue: 'vCard (.vcf)' })}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {t('export.vcardDesc', { defaultValue: 'Compatible with Apple Contacts, Outlook, Google Contacts' })}
                </p>
              </div>
            </div>
            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                format === 'csv' ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
              )}
              onClick={() => onFormatChange('csv')}
            >
              <RadioGroupItem value="csv" id="format-csv" />
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              <div>
                <Label htmlFor="format-csv" className="cursor-pointer font-medium">
                  {t('export.csv', { defaultValue: 'CSV (.csv)' })}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {t('export.csvDesc', { defaultValue: 'Compatible with Excel, Google Sheets, and other tools' })}
                </p>
              </div>
            </div>
          </RadioGroup>
        </div>

        {format === 'csv' && availableFields.length > 0 && (
          <CsvFieldSelector
            fields={availableFields}
            selectedFields={selectedFields}
            onFieldToggle={onFieldToggle}
            onSelectAll={onSelectAllFields}
          />
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onCancel} data-testid="export-cancel">
          {t('common.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button
          onClick={onExport}
          disabled={format === 'csv' && selectedFields.length === 0}
          data-testid="export-confirm"
        >
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('export.exportButton', {
            count: contactCount,
            defaultValue: `Export ${contactCount} contact(s)`,
          })}
        </Button>
      </DialogFooter>
    </>
  );
};

interface CsvFieldSelectorProps {
  fields: ExportableField[];
  selectedFields: string[];
  onFieldToggle: (key: string) => void;
  onSelectAll: () => void;
}

const CsvFieldSelector: React.FC<CsvFieldSelectorProps> = ({
  fields,
  selectedFields,
  onFieldToggle,
  onSelectAll,
}) => {
  const { t } = useTranslation();
  const allSelected = selectedFields.length === fields.length;

  const groupedFields = useMemo(() => {
    const groups: Record<string, ExportableField[]> = {};
    for (const field of fields) {
      if (!groups[field.category]) {
        groups[field.category] = [];
      }
      groups[field.category].push(field);
    }
    return groups;
  }, [fields]);

  return (
    <div data-testid="csv-field-selector">
      <div className="flex items-center justify-between mb-2">
        <Label className="font-medium">
          {t('export.fieldsLabel', { defaultValue: 'Select Fields' })}
        </Label>
        <Button
          variant="ghost"
          size="sm"
          onClick={onSelectAll}
          data-testid="export-select-all"
        >
          {allSelected
            ? t('export.deselectAll', { defaultValue: 'Deselect All' })
            : t('export.selectAll', { defaultValue: 'Select All' })}
        </Button>
      </div>
      <div className="max-h-48 overflow-y-auto rounded-md border p-3 space-y-3">
        {Object.entries(groupedFields).map(([category, categoryFields]) => (
          <div key={category}>
            <p className="text-xs font-medium text-muted-foreground uppercase mb-1">
              {t(`export.category.${category}`, { defaultValue: category })}
            </p>
            <div className="space-y-1">
              {categoryFields.map((field) => (
                <div key={field.key} className="flex items-center space-x-2">
                  <Checkbox
                    id={`field-${field.key}`}
                    checked={selectedFields.includes(field.key)}
                    onCheckedChange={() => onFieldToggle(field.key)}
                  />
                  <Label htmlFor={`field-${field.key}`} className="text-sm cursor-pointer">
                    {field.label}
                  </Label>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground mt-1">
        {t('export.fieldsSelected', {
          count: selectedFields.length,
          total: fields.length,
          defaultValue: `${selectedFields.length} of ${fields.length} fields selected`,
        })}
      </p>
    </div>
  );
};

interface ProgressViewProps {
  progress: { current: number; total: number; percentage: number; phase: string } | null;
}

const ProgressView: React.FC<ProgressViewProps> = ({ progress }) => {
  const { t } = useTranslation();

  return (
    <div className="py-8 space-y-4" data-testid="export-progress">
      <div className="flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      </div>
      <div className="text-center">
        <p className="font-medium">
          {t('export.exporting', { defaultValue: 'Exporting contacts...' })}
        </p>
        {progress && (
          <>
            <p className="text-sm text-muted-foreground mt-1">
              {t('export.progressDetail', {
                current: progress.current,
                total: progress.total,
                defaultValue: `${progress.current} of ${progress.total} contacts`,
              })}
            </p>
            <Progress value={progress.percentage} className="mt-3" />
          </>
        )}
      </div>
    </div>
  );
};

interface SuccessViewProps {
  count: number;
  path: string;
  format: ExportFormat;
  onClose: () => void;
}

const SuccessView: React.FC<SuccessViewProps> = ({ count, path, format, onClose }) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="py-6 space-y-3 text-center" data-testid="export-success">
        <CheckCircle2 className="h-12 w-12 text-green-500 mx-auto" aria-hidden="true" />
        <p className="font-medium text-lg">
          {t('export.successTitle', { defaultValue: 'Export Complete' })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('export.successDetail', {
            count,
            format: format.toUpperCase(),
            defaultValue: `Successfully exported ${count} contact(s) as ${format.toUpperCase()}.`,
          })}
        </p>
        <p className="text-xs text-muted-foreground break-all">{path}</p>
      </div>
      <DialogFooter>
        <Button onClick={onClose} data-testid="export-done">
          {t('common.done', { defaultValue: 'Done' })}
        </Button>
      </DialogFooter>
    </>
  );
};

interface ErrorViewProps {
  error: string;
  onRetry: () => void;
  onClose: () => void;
}

const ErrorView: React.FC<ErrorViewProps> = ({ error, onRetry, onClose }) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="py-6 space-y-3 text-center" data-testid="export-error">
        <AlertCircle className="h-12 w-12 text-destructive mx-auto" aria-hidden="true" />
        <p className="font-medium text-lg">
          {t('export.errorTitle', { defaultValue: 'Export Failed' })}
        </p>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('common.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button onClick={onRetry}>
          {t('export.retry', { defaultValue: 'Retry' })}
        </Button>
      </DialogFooter>
    </>
  );
};

export default ExportDialog;
