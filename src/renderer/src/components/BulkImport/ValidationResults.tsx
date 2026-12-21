// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Results Component
 *
 * Displays validation results with errors, warnings, and statistics
 * Allows downloading error report and proceeding to import
 *
 * Feature: 001-csv-bulk-import (T072-T077)
 */

import React, { useState } from 'react';
import { ValidationPrompt } from './components/ValidationPrompt';
import { ValidationLoading } from './components/ValidationLoading';
import { ValidationResultsContent } from './components/ValidationResultsContent';

interface ValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

interface ValidationResult {
  sessionId: string;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: ValidationError[];
  validatedAt: string;
}

interface ValidationResultsProps {
  sessionId: string;
  validationResult: ValidationResult | null;
  isValidating: boolean;
  onStartValidation: () => void;
  onDownloadErrorReport: () => void;
  onProceedToImport: () => void;
  onBack: () => void;
  /** Rows matching existing contacts (DW-1132); null when unknown. */
  matchedCount?: number | null;
  'data-testid'?: string;
}

export const ValidationResults: React.FC<ValidationResultsProps> = ({
  sessionId: _sessionId,
  validationResult,
  isValidating,
  onStartValidation,
  onDownloadErrorReport,
  onProceedToImport,
  onBack,
  matchedCount = null,
  'data-testid': dataTestId,
}) => {
  const [selectedErrorType, setSelectedErrorType] = useState<string | null>(
    null
  );

  if (!validationResult && !isValidating) {
    return (
      <ValidationPrompt
        onStartValidation={onStartValidation}
        onBack={onBack}
        data-testid={dataTestId}
      />
    );
  }

  if (isValidating) {
    return <ValidationLoading data-testid={dataTestId} />;
  }

  // Validation complete - show results
  if (!validationResult) return null;

  return (
    <ValidationResultsContent
      validationResult={validationResult}
      selectedErrorType={selectedErrorType}
      onSelectErrorType={setSelectedErrorType}
      onDownloadErrorReport={onDownloadErrorReport}
      onProceedToImport={onProceedToImport}
      onBack={onBack}
      matchedCount={matchedCount}
      data-testid={dataTestId}
    />
  );
};
