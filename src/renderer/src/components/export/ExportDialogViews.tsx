// SPDX-License-Identifier: EUPL-1.2
/**
 * ExportDialog Sub-components
 * Extracted from ExportDialog.tsx to comply with max-lines rule.
 *
 * Contains: FormView, CsvFieldSelector, ProgressView, SuccessView, ErrorView
 */
import React, { useMemo } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  DialogFooter,
  Button,
  RadioGroup,
  RadioGroupItem,
  Label,
  Checkbox,
} from '../../ui';
import { useTranslation } from '../../hooks';
import type {
  ExportFormat,
  ExportableField,
} from '../../hooks/export/useExport';
import { cn } from '../../utils/cn';
import { ScopeSelector } from './ScopeSelector';
import type { ExportScope } from './useExportScope';

// Re-export for backward compatibility (tests and callers importing ExportScope from Views)
export type { ExportScope };

// ==================== FormView ====================

export interface FormViewProps {
  format: ExportFormat;
  onFormatChange: (f: ExportFormat) => void;
  availableFields: ExportableField[];
  selectedFields: string[];
  onFieldToggle: (key: string) => void;
  onSelectAllFields: () => void;
  contactCount: number;
  onExport: () => void;
  onCancel: () => void;
  // Story 10.2: scope selector props (all optional for backward compat)
  scope?: ExportScope;
  onScopeChange?: (s: ExportScope) => void;
  scopeAvailability?: { all: boolean; filtered: boolean; selected: boolean };
  scopeCounts?: { all: number; filtered: number; selected: number };
  scopeError?: string | null;
  isOverLimit?: boolean;
  isEmpty?: boolean;
  maxContacts?: number;
  /** Inline hint shown under the "Current Filter" scope row. Story 10.2 P5. */
  filteredScopeHint?: string | null;
}

export const FormView: React.FC<FormViewProps> = (props) => {
  const {
    format,
    onFormatChange,
    availableFields,
    selectedFields,
    onFieldToggle,
    onSelectAllFields,
    contactCount,
    onExport,
    onCancel,
    scope,
    onScopeChange,
    scopeAvailability,
    scopeCounts,
    scopeError,
    isOverLimit,
    isEmpty,
    maxContacts,
    filteredScopeHint,
  } = props;
  const { t } = useTranslation();
  const showScopeSelector = scope !== undefined && onScopeChange !== undefined;

  return (
    <>
      <div className="space-y-4 py-2">
        {showScopeSelector && scopeAvailability && scopeCounts && (
          <ScopeSelector
            scope={scope!}
            onChange={onScopeChange!}
            availability={scopeAvailability}
            counts={scopeCounts}
            filteredHint={filteredScopeHint}
          />
        )}
        {scopeError && (
          <div
            role="alert"
            className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive"
            data-testid="export-scope-error"
          >
            {scopeError}
          </div>
        )}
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
                format === 'vcard'
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              )}
              onClick={() => onFormatChange('vcard')}
            >
              <RadioGroupItem value="vcard" id="format-vcard" />
              <FileText className="h-5 w-5" aria-hidden="true" />
              <div>
                <Label
                  htmlFor="format-vcard"
                  className="cursor-pointer font-medium"
                >
                  {t('export.vcard', { defaultValue: 'vCard (.vcf)' })}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {t('export.vcardDesc', {
                    defaultValue:
                      'Compatible with Apple Contacts, Outlook, Google Contacts',
                  })}
                </p>
              </div>
            </div>
            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                format === 'csv'
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              )}
              onClick={() => onFormatChange('csv')}
            >
              <RadioGroupItem value="csv" id="format-csv" />
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              <div>
                <Label
                  htmlFor="format-csv"
                  className="cursor-pointer font-medium"
                >
                  {t('export.csv', { defaultValue: 'CSV (.csv)' })}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {t('export.csvDesc', {
                    defaultValue:
                      'Compatible with Excel, Google Sheets, and other tools',
                  })}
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
        <Button
          variant="outline"
          onClick={onCancel}
          data-testid="export-cancel"
        >
          {t('common.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button
          onClick={onExport}
          disabled={
            (format === 'csv' && selectedFields.length === 0) ||
            isEmpty === true ||
            isOverLimit === true
          }
          data-testid="export-confirm"
        >
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('export.exportButton', {
            count: contactCount,
            defaultValue: `Export ${contactCount} contact(s)`,
          })}
        </Button>
      </DialogFooter>
      {isOverLimit === true && maxContacts !== undefined && (
        <p className="text-xs text-muted-foreground mt-2" role="status">
          {t('export.overLimitHint', {
            max: maxContacts,
            defaultValue: `Reduce your selection to ${maxContacts} contacts or fewer.`,
          })}
        </p>
      )}
    </>
  );
};

// ==================== CsvFieldSelector ====================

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
                  <Label
                    htmlFor={`field-${field.key}`}
                    className="text-sm cursor-pointer"
                  >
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

// Re-export status views from their dedicated file so existing imports keep working.
export {
  ProgressView,
  SuccessView,
  ErrorView,
  type ProgressViewProps,
  type SuccessViewProps,
  type ErrorViewProps,
} from './ExportStatusViews';
