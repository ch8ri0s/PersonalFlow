// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Progress State Component
 * Shows import progress with statistics
 */

import React from 'react';
import { useTranslation } from '../../../hooks';
import { ProgressCircle } from './ProgressCircle';
import { ProgressStats } from './ProgressStats';
import { ImportSettingsInfo } from './ImportSettingsInfo';

interface ImportProgress {
  processedRows: number;
  successfulRows: number;
  failedRows: number;
  totalRows: number;
}

interface ImportOptions {
  duplicate_handling: 'skip' | 'update' | 'create_anyway';
  create_companies: boolean;
}

interface ImportProgressStateProps {
  progress: ImportProgress | null;
  /** Whole percent; null while unknown. */
  percentage: number | null;
  estimatedTimeRemaining: string;
  importOptions: ImportOptions;
  /** Stop between batches (DW-1132); omitted, no Stop button shows. */
  onStop?: () => void;
  /** A stop was asked and the import has not answered yet. */
  isStopping?: boolean;
  'data-testid'?: string;
}

export const ImportProgressState: React.FC<ImportProgressStateProps> = ({
  progress,
  percentage,
  estimatedTimeRemaining,
  importOptions,
  onStop,
  isStopping = false,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const progressText = () => {
    if (progress) {
      return t('importProgress.rowsProcessed', {
        processed: progress.processedRows,
        total: progress.totalRows,
      });
    }
    // A host percent (the onboarding dialog) without row counts.
    if (percentage !== null) {
      return t('importProgress.percentImported', { percent: percentage });
    }
    return t('importProgress.startingImport');
  };

  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-progress` : 'import-execution-progress'
      }
      className="space-y-6"
    >
      {/* Progress header */}
      <div
        data-testid="import-execution-progress-header"
        className="text-center"
      >
        <ProgressCircle percentage={percentage ?? 0} />
        <h3 className="text-lg font-semibold text-foreground mt-4">
          {t('importProgress.importing')}
        </h3>
        <p className="text-sm text-muted-foreground mt-1">{progressText()}</p>
      </div>

      {/* Progress stats */}
      {progress && (
        <ProgressStats
          progress={progress}
          estimatedTimeRemaining={estimatedTimeRemaining}
        />
      )}

      {/* Progress bar */}
      <div
        data-testid="import-execution-progress-bar"
        className="bg-muted rounded-full h-2 overflow-hidden"
      >
        <div
          className="bg-primary h-full transition-all duration-300"
          style={{ width: `${percentage ?? 0}%` }}
        />
      </div>

      {/* Import options info */}
      <ImportSettingsInfo importOptions={importOptions} />

      {onStop && (
        <div className="flex items-center justify-end gap-3">
          {/* Announced once when a stop is asked (DW-1132 review). */}
          <span
            role="status"
            className="text-sm text-muted-foreground"
            data-testid="import-execution-stop-status"
          >
            {isStopping ? t('bulkImport.stop.stopping') : ''}
          </span>
          <button
            type="button"
            data-testid="import-execution-stop"
            // aria-disabled, not disabled: the button keeps keyboard focus
            // after the click instead of dropping it to the page.
            aria-disabled={isStopping}
            onClick={isStopping ? undefined : onStop}
            className="px-4 py-2 border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50 aria-disabled:opacity-50 aria-disabled:cursor-not-allowed"
          >
            {t('bulkImport.stop.button')}
          </button>
        </div>
      )}
    </div>
  );
};
