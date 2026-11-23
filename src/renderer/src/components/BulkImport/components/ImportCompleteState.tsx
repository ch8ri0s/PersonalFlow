// SPDX-License-Identifier: EUPL-1.2

/**
 * Import Complete State Component
 * Displays final import results
 */

import React from 'react';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { ImportResultSummary } from './ImportResultSummary';
import { ErrorTable } from './ErrorTable';

interface ImportResult {
  totalProcessed: number;
  successful: number;
  failed: number;
  errors: Array<{
    rowNumber: number;
    error: string;
  }>;
}

interface ImportCompleteStateProps {
  result: ImportResult;
  onViewContacts: () => void;
  onImportAnother: () => void;
  'data-testid'?: string;
}

export const ImportCompleteState: React.FC<ImportCompleteStateProps> = ({
  result,
  onViewContacts,
  onImportAnother,
  'data-testid': dataTestId,
}) => {
  const hasErrors = result.failed > 0;

  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-complete` : 'import-execution-complete'
      }
      className="space-y-6"
    >
      {/* Success header */}
      <div
        data-testid="import-execution-complete-header"
        className="text-center"
      >
        <div className="w-16 h-16 bg-success-600/10 border border-success-600/30 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-10 h-10 text-success-600 dark:text-success-400" />
        </div>
        <h3 className="text-lg font-semibold text-foreground">
          Import Complete!
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          Successfully imported {result.successful} of {result.totalProcessed}{' '}
          contacts
        </p>
      </div>

      {/* Result summary */}
      <ImportResultSummary result={result} />

      {/* Success message or warnings */}
      {!hasErrors ? (
        <div
          data-testid="import-execution-complete-success"
          className="flex items-start space-x-2 p-4 bg-success-600/10 border border-success-600/30 rounded-lg"
        >
          <CheckCircle className="w-5 h-5 text-success-600 dark:text-success-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              All contacts imported successfully!
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {result.successful} new contacts have been added to your CRM.
            </p>
          </div>
        </div>
      ) : (
        <div
          data-testid="import-execution-complete-warning"
          className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Import completed with some errors
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {result.successful} contacts imported, {result.failed} failed.
              Check the error report below for details.
            </p>
          </div>
        </div>
      )}

      {/* Error details */}
      {hasErrors && result.errors.length > 0 && (
        <ErrorTable errors={result.errors} />
      )}

      {/* Action buttons */}
      <div className="flex justify-between pt-4">
        <button
          type="button"
          data-testid="import-execution-complete-view-contacts"
          onClick={onViewContacts}
          className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          View Contacts
        </button>
        <button
          type="button"
          data-testid="import-execution-complete-import-another"
          onClick={onImportAnother}
          className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90"
        >
          Import Another File
        </button>
      </div>
    </div>
  );
};
