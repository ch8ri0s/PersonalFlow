// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Results Content Component
 * Main content display after validation completes
 */

import React from 'react';
import { AlertCircle, CheckCircle, Users } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { ValidationSummaryCards } from './ValidationSummaryCards';
import { ErrorBreakdownPanel } from './ErrorBreakdownPanel';

interface ValidationError {
  rowNumber: number;
  fieldName: string;
  errorType: string;
  errorMessage: string;
}

interface ValidationResult {
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  errors: ValidationError[];
}

interface ValidationResultsContentProps {
  validationResult: ValidationResult;
  selectedErrorType: string | null;
  onSelectErrorType: (type: string | null) => void;
  onDownloadErrorReport: () => void;
  onProceedToImport: () => void;
  onBack: () => void;
  /**
   * DW-1132: rows that match a contact you already have (null when the
   * check did not run or failed). The next step says what happens to them.
   */
  matchedCount?: number | null;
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
  matchedCount = null,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const hasErrors = validationResult.errorCount > 0;
  const canProceed = validationResult.validCount > 0;

  return (
    <div data-testid={dataTestId || 'validation-results'} className="space-y-6">
      <ValidationSummaryCards validationResult={validationResult} />

      {!hasErrors ? (
        <div
          data-testid="validation-results-success"
          className="flex items-start space-x-2 p-4 bg-success-600/10 border border-success-600/30 rounded-lg"
        >
          <CheckCircle
            aria-hidden="true"
            className="w-5 h-5 text-success-600 dark:text-success-400 flex-shrink-0 mt-0.5"
          />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              {t('bulkImport.validation.successTitle')}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {t('bulkImport.validation.successDetail', {
                count: validationResult.validCount,
              })}
            </p>
          </div>
        </div>
      ) : (
        <div
          data-testid="validation-results-warning"
          className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
        >
          <AlertCircle
            aria-hidden="true"
            className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5"
          />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              {t('bulkImport.validation.issuesTitle')}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {t('bulkImport.validation.issuesDetail', {
                count: validationResult.errorCount,
                valid: validationResult.validCount,
              })}
            </p>
          </div>
        </div>
      )}

      {matchedCount !== null && matchedCount > 0 && (
        <div
          data-testid="validation-results-existing-matches"
          className="flex items-start space-x-2 p-4 bg-muted/50 border rounded-lg"
        >
          <Users
            aria-hidden="true"
            className="w-5 h-5 text-muted-foreground flex-shrink-0 mt-0.5"
          />
          <p className="flex-1 text-sm text-foreground">
            {t('bulkImport.validation.existingMatches', {
              count: matchedCount,
            })}
          </p>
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
          type="button"
          data-testid="validation-results-back"
          onClick={onBack}
          className="px-4 py-2 border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          {t('bulkImport.back')}
        </button>
        <button
          type="button"
          data-testid="validation-results-proceed"
          onClick={onProceedToImport}
          disabled={!canProceed}
          className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {hasErrors
            ? t('bulkImport.validation.proceedWithValid', {
                count: validationResult.validCount,
              })
            : t('bulkImport.validation.proceed')}
        </button>
      </div>
    </div>
  );
};
