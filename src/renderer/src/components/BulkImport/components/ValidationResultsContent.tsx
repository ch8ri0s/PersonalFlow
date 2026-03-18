// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Results Content Component
 * Main content display after validation completes
 */

import React from 'react';
import { AlertCircle, CheckCircle } from 'lucide-react';
import { ValidationSummaryCards } from './ValidationSummaryCards';
import { ErrorBreakdownPanel } from './ErrorBreakdownPanel';

interface ValidationError {
  row_number: number;
  field_name: string;
  error_type: string;
  error_message: string;
}

interface ValidationResult {
  valid_count: number;
  error_count: number;
  duplicate_count: number;
  errors: ValidationError[];
}

interface ValidationResultsContentProps {
  validationResult: ValidationResult;
  selectedErrorType: string | null;
  onSelectErrorType: (type: string | null) => void;
  onDownloadErrorReport: () => void;
  onProceedToImport: () => void;
  onBack: () => void;
  'data-testid'?: string;
}

export const ValidationResultsContent: React.FC<
  ValidationResultsContentProps
> = ({
  validationResult,
  selectedErrorType,
  onSelectErrorType,
  onDownloadErrorReport,
  onProceedToImport,
  onBack,
  'data-testid': dataTestId,
}) => {
  const hasErrors = validationResult.error_count > 0;
  const canProceed = validationResult.valid_count > 0;

  return (
    <div data-testid={dataTestId || 'validation-results'} className="space-y-6">
      <ValidationSummaryCards validationResult={validationResult} />

      {!hasErrors ? (
        <div
          data-testid="validation-results-success"
          className="flex items-start space-x-2 p-4 bg-success-600/10 border border-success-600/30 rounded-lg"
        >
          <CheckCircle className="w-5 h-5 text-success-600 dark:text-success-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Validation Successful
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              All {validationResult.valid_count} rows passed validation. Ready
              to import!
            </p>
          </div>
        </div>
      ) : (
        <div
          data-testid="validation-results-warning"
          className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Validation Issues Found
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {validationResult.error_count} rows have errors. You can proceed
              with {validationResult.valid_count} valid rows, or fix the errors
              and re-upload.
            </p>
          </div>
        </div>
      )}

      {hasErrors && (
        <ErrorBreakdownPanel
          errors={validationResult.errors}
          selectedErrorType={selectedErrorType}
          onSelectErrorType={onSelectErrorType}
          onDownloadReport={onDownloadErrorReport}
        />
      )}

      <div className="flex justify-between pt-4">
        <button
          data-testid="validation-results-back"
          onClick={onBack}
          className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          Back
        </button>
        <button
          data-testid="validation-results-proceed"
          onClick={onProceedToImport}
          disabled={!canProceed}
          className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {hasErrors
            ? `Configure Import (${validationResult.valid_count} Valid Rows)`
            : 'Next: Configure Import'}
        </button>
      </div>
    </div>
  );
};
