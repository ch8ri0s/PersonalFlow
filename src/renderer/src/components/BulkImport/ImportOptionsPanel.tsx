// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Options Panel Component
 *
 * Allows users to configure import settings before execution:
 * - Duplicate handling strategy
 * - Company creation
 * - Tag assignment
 * - Batch size
 * - The row preview (DW-1132): per row, create / update / skip / error under
 *   the duplicate handling currently chosen
 *
 * Feature: 001-csv-bulk-import (Enhancement)
 */

import React, { useMemo, useState } from 'react';
import { AlertCircle, Settings } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import type { CsvDuplicatePreview } from '../../ipc/operations/miscOperations';
import {
  buildImportPreview,
  type PreviewValidationError,
} from './importPreview';
import { ImportRowPreview } from './components/ImportRowPreview';
import { DuplicateHandlingOptions } from './components/DuplicateHandlingOptions';
import { AdditionalImportOptions } from './components/AdditionalImportOptions';
import { ImportSummaryBox } from './components/ImportSummaryBox';
import { DuplicateWarning } from './components/DuplicateWarning';

export interface ImportOptions {
  duplicate_handling: 'skip' | 'update' | 'create_anyway';
  create_companies: boolean;
  auto_tag: boolean;
  tag_name?: string;
  batch_size: number;
  user_id?: string;
}

interface ImportOptionsPanelProps {
  onOptionsConfigured: (options: ImportOptions) => void;
  onBack: () => void;
  validRowCount: number;
  duplicateCount: number;
  /** Rows matched against existing contacts; null when not checked. */
  duplicatePreview?: CsvDuplicatePreview | null;
  /** The existing-contact check failed: the preview cannot be shown. */
  duplicateCheckFailed?: boolean;
  /** The validation errors, numbered like the preview rows. */
  validationErrors?: PreviewValidationError[];
  'data-testid'?: string;
}

export const ImportOptionsPanel: React.FC<ImportOptionsPanelProps> = ({
  onOptionsConfigured,
  onBack,
  validRowCount,
  duplicateCount,
  duplicatePreview = null,
  duplicateCheckFailed = false,
  validationErrors = [],
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ImportOptions>({
    duplicate_handling: 'skip',
    create_companies: true,
    auto_tag: true,
    tag_name: `Import ${new Date().toLocaleDateString()}`,
    batch_size: 100,
  });

  const handleSubmit = () => {
    onOptionsConfigured(options);
  };

  const previewRows = useMemo(
    () =>
      duplicatePreview
        ? buildImportPreview(
            duplicatePreview,
            validationErrors,
            options.duplicate_handling
          )
        : null,
    [duplicatePreview, validationErrors, options.duplicate_handling]
  );

  return (
    <div
      data-testid={dataTestId || 'import-options-panel'}
      className="space-y-6"
    >
      {/* Header */}
      <div>
        <h3 className="text-lg font-semibold text-foreground flex items-center">
          <Settings aria-hidden="true" className="w-5 h-5 mr-2" />
          {t('bulkImport.importOptions')}
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          {t('bulkImport.importOptionsDescription')}
        </p>
      </div>

      <ImportSummaryBox
        validRowCount={validRowCount}
        duplicateCount={duplicateCount}
      />

      {/* Duplicate Handling */}
      <DuplicateHandlingOptions
        value={options.duplicate_handling}
        onChange={(value) =>
          setOptions({ ...options, duplicate_handling: value })
        }
      />

      {previewRows && <ImportRowPreview rows={previewRows} />}
      {duplicateCheckFailed && (
        <div
          role="status"
          data-testid="import-preview-check-failed"
          className="flex items-start gap-2 p-3 bg-warning-600/10 border border-warning-600/30 rounded-lg text-sm text-foreground"
        >
          <AlertCircle
            aria-hidden="true"
            className="w-4 h-4 mt-0.5 flex-shrink-0 text-warning-600 dark:text-warning-400"
          />
          {t('bulkImport.preview.checkFailed')}
        </div>
      )}

      {/* Additional Options */}
      <AdditionalImportOptions
        createCompanies={options.create_companies}
        autoTag={options.auto_tag}
        tagName={options.tag_name}
        batchSize={options.batch_size}
        onCreateCompaniesChange={(value) =>
          setOptions({ ...options, create_companies: value })
        }
        onAutoTagChange={(value) => setOptions({ ...options, auto_tag: value })}
        onTagNameChange={(value) => setOptions({ ...options, tag_name: value })}
        onBatchSizeChange={(value) =>
          setOptions({ ...options, batch_size: value })
        }
      />

      {options.duplicate_handling === 'create_anyway' && <DuplicateWarning />}

      {/* Navigation */}
      <div className="flex justify-between pt-4">
        <button
          type="button"
          data-testid="import-options-panel-back"
          onClick={onBack}
          className="px-4 py-2 border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          {t('bulkImport.back')}
        </button>
        <button
          type="button"
          data-testid="import-options-panel-submit"
          onClick={handleSubmit}
          className="px-6 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90"
        >
          {t('bulkImport.startImport')}
        </button>
      </div>
    </div>
  );
};
