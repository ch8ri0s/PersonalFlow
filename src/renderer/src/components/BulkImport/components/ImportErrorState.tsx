// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Error State Component
 * The CSV import did not finish: the reason (`role="alert"`), Back and
 * "Try again" (Story 93.5).
 */

import React, { useEffect, useRef } from 'react';
import { XCircle } from 'lucide-react';
import { useTranslation } from '../../../hooks';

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
  const { t } = useTranslation();
  // The progress view unmounts: move focus here so it never drops to the body.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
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
        <XCircle
          aria-hidden="true"
          className="w-5 h-5 text-error-600 dark:text-error-500 flex-shrink-0 mt-0.5"
        />
        <div className="flex-1">
          {/* Focus lands on the heading; only the reason is a live alert, so
              the title is not announced twice. */}
          <h3
            ref={headingRef}
            tabIndex={-1}
            className="text-sm font-medium text-foreground outline-none"
          >
            {t('bulkImport.csvFailed.title')}
          </h3>
          <p role="alert" className="text-sm text-muted-foreground mt-1">
            {error || t('bulkImport.csvFailed.unknown')}
          </p>
        </div>
      </div>

      <div className="flex justify-between pt-4">
        <button
          type="button"
          data-testid="import-execution-error-back"
          onClick={onBack}
          className="px-4 py-2 border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50"
        >
          {t('bulkImport.back')}
        </button>
        <button
          type="button"
          data-testid="import-execution-error-retry"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90"
        >
          {t('bulkImport.csvFailed.tryAgain')}
        </button>
      </div>
    </div>
  );
};
