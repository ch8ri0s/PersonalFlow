// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Error State Component
 * Displays error message with retry and back options
 */

import React from 'react';
import { XCircle } from 'lucide-react';

interface ImportErrorStateProps {
  error: string;
  onBack: () => void;
  onRetry: () => void;
  'data-testid'?: string;
}

export const ImportErrorState: React.FC<ImportErrorStateProps> = ({
  error,
  onBack,
  onRetry,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-error` : 'import-execution-error'
      }
      className="space-y-6"
    >
      <div
        data-testid="import-execution-error-message"
        className="flex items-start space-x-2 p-4 bg-error-500/10 border border-error-500/30 rounded-lg"
      >
        <XCircle className="w-5 h-5 text-error-600 dark:text-error-500 flex-shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-medium text-foreground">Import Failed</p>
          <p className="text-sm text-muted-foreground mt-1">{error}</p>
        </div>
      </div>

      <div className="flex justify-between pt-4">
        <button
          data-testid="import-execution-error-back"
          onClick={onBack}
          className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          Back
        </button>
        <button
          data-testid="import-execution-error-retry"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90"
        >
          Retry Import
        </button>
      </div>
    </div>
  );
};
