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
  row_number: number;
  field_name: string;
  error_type: string;
  error_message: string;
}

interface ValidationResult {
  session_id: string;
  valid_count: number;
  error_count: number;
  duplicate_count: number;
  errors: ValidationError[];
  validated_at: string;
}

interface ValidationResultsProps {
  sessionId: string;
  validationResult: ValidationResult | null;
  isValidating: boolean;
  onStartValidation: () => void;
  onDownloadErrorReport: () => void;
  onProceedToImport: () => void;
  onBack: () => void;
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
      data-testid={dataTestId}
    />
  );
};
