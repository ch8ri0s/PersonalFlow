// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Execution Component
 *
 * Handles CSV import execution with real-time progress tracking
 * Displays import statistics and results
 *
 * Feature: 001-csv-bulk-import (T096-T111)
 */

import React, { useEffect } from 'react';
import { useImportExecution } from './hooks/useImportExecution';
import { useImportProgress } from './hooks/useImportProgress';
import {
  useTimeEstimation,
  getProgressPercentage,
} from './hooks/useTimeEstimation';
import { ImportErrorState } from './components/ImportErrorState';
import { ImportProgressState } from './components/ImportProgressState';
import { ImportCompleteState } from './components/ImportCompleteState';

interface ImportResult {
  session_id: string;
  total_processed: number;
  successful: number;
  failed: number;
  skipped: number;
  errors: Array<{
    row_number: number;
    error: string;
  }>;
  completed_at: string;
}

interface ImportExecutionProps {
  sessionId: string;
  mappings: any[];
  importOptions: {
    duplicate_handling: 'skip' | 'update' | 'create_anyway';
    create_companies: boolean;
    user_id?: string;
  };
  onImportComplete: (result: ImportResult) => void;
  onBack: () => void;
  'data-testid'?: string;
}

export const ImportExecution: React.FC<ImportExecutionProps> = ({
  sessionId,
  mappings,
  importOptions,
  onImportComplete,
  onBack,
  'data-testid': dataTestId,
}) => {
  const { isImporting, result, error, startTime, startImport, setIsImporting } =
    useImportExecution({
      sessionId,
      mappings,
      importOptions,
      onImportComplete,
    });

  const { progress } = useImportProgress(sessionId, isImporting, () =>
    setIsImporting(false)
  );

  const estimatedTimeRemaining = useTimeEstimation(progress, startTime);
  const percentage = getProgressPercentage(progress);

  // Start import automatically on mount
  useEffect(() => {
    startImport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Error state
  if (error) {
    return (
      <ImportErrorState
        error={error}
        onBack={onBack}
        onRetry={startImport}
        data-testid={dataTestId}
      />
    );
  }

  // Import in progress
  if (isImporting && !result) {
    return (
      <ImportProgressState
        progress={progress}
        percentage={percentage}
        estimatedTimeRemaining={estimatedTimeRemaining}
        importOptions={importOptions}
        data-testid={dataTestId}
      />
    );
  }

  // Import complete
  if (result) {
    return <ImportCompleteState result={result} data-testid={dataTestId} />;
  }

  return null;
};
