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
import {
  useImportExecution,
  type CsvImportStatus,
} from './hooks/useImportExecution';
import { useImportProgress } from './hooks/useImportProgress';
import {
  useTimeEstimation,
  getProgressPercentage,
} from './hooks/useTimeEstimation';
import { ImportErrorState } from './components/ImportErrorState';
import { ImportProgressState } from './components/ImportProgressState';
import { ImportCompleteState } from './components/ImportCompleteState';

interface ImportExecutionProps {
  sessionId: string;
  mappings: unknown[];
  importOptions: {
    duplicate_handling: 'skip' | 'update' | 'create_anyway';
    create_companies: boolean;
    user_id?: string;
  };
  /** Each status the import goes through (importing, then done or failed). */
  onStatusChange?: (status: CsvImportStatus) => void;
  /**
   * Progress computed by the host (Story 93.5: stored contact count delta
   * over the row total); `null` shows it as unknown. When given, the
   * session-entity poll (`get-progress`) does not run.
   */
  percentage?: number | null;
  onBack: () => void;
  /** Leave the summary for the contacts list (the page only). */
  onViewContacts?: () => void;
  /** Leave the summary to start over with a new file (the page only). */
  onImportAnother?: () => void;
  /** Close the host (the onboarding dialog only). */
  onClose?: () => void;
  'data-testid'?: string;
}

export const ImportExecution: React.FC<ImportExecutionProps> = ({
  sessionId,
  mappings,
  importOptions,
  onStatusChange,
  percentage: externalPercentage,
  onBack,
  onViewContacts,
  onImportAnother,
  onClose,
  'data-testid': dataTestId,
}) => {
  const {
    isImporting,
    result,
    error,
    startTime,
    startImport,
    stopImport,
    isStopping,
    setIsImporting,
  } = useImportExecution({
    sessionId,
    mappings,
    importOptions,
    onStatusChange,
  });

  const { progress } = useImportProgress(
    sessionId,
    isImporting && externalPercentage === undefined,
    () => setIsImporting(false)
  );

  const estimatedTimeRemaining = useTimeEstimation(progress, startTime);
  // Unknown stays null (no row counts yet, or the host cannot tell).
  let percentage: number | null = externalPercentage ?? null;
  if (externalPercentage === undefined) {
    percentage = progress ? getProgressPercentage(progress) : null;
  }

  // Start import automatically on mount
  useEffect(() => {
    startImport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Error state
  if (error !== null) {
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
        onStop={stopImport}
        isStopping={isStopping}
        data-testid={dataTestId}
      />
    );
  }

  // Import complete
  if (result) {
    return (
      <ImportCompleteState
        result={result}
        onViewContacts={onViewContacts}
        onImportAnother={onImportAnother}
        onClose={onClose}
        data-testid={dataTestId}
      />
    );
  }

  return null;
};
