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
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  total_rows: number;
}

interface ImportOptions {
  duplicate_handling: 'skip' | 'update' | 'create_anyway';
  create_companies: boolean;
}

interface ImportProgressStateProps {
  progress: ImportProgress | null;
  percentage: number;
  estimatedTimeRemaining: string;
  importOptions: ImportOptions;
  'data-testid'?: string;
}

export const ImportProgressState: React.FC<ImportProgressStateProps> = ({
  progress,
  percentage,
  estimatedTimeRemaining,
  importOptions,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();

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
        <ProgressCircle percentage={percentage} />
        <h3 className="text-lg font-semibold text-foreground mt-4">
          {t('importProgress.importing')}
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          {progress
            ? t('importProgress.rowsProcessed', {
                processed: progress.processed_rows,
                total: progress.total_rows,
              })
            : t('importProgress.startingImport')}
        </p>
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
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Import options info */}
      <ImportSettingsInfo importOptions={importOptions} />
    </div>
  );
};
