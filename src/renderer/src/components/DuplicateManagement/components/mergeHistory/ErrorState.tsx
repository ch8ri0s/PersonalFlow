// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaExclamationTriangle } from 'react-icons/fa';
import { useTranslation } from '../../../../hooks';

interface ErrorStateProps {
  error: string;
  onDismiss: () => void;
}

/**
 * Error state component for merge history loading failures
 */
export const ErrorState: React.FC<ErrorStateProps> = ({ error, onDismiss }) => {
  const { tDuplicates, tAccessibility, tCommon } = useTranslation();
  const headingId = 'merge-history-error-heading';

  return (
    <div
      className="rounded-lg border border-error-300 bg-error-50 p-4"
      role="alert"
      aria-labelledby={headingId}
      data-testid="merge-history-error"
    >
      <div className="flex items-start">
        <FaExclamationTriangle
          className="mt-0.5 h-5 w-5 text-error-600"
          aria-hidden="true"
        />
        <div className="ml-3 flex-1">
          <h3
            id={headingId}
            className="text-sm font-medium text-error-700"
            data-testid="merge-history-error-title"
          >
            {tDuplicates('mergeHistory.errorLoading')}
          </h3>
          <p
            className="mt-1 text-sm text-error-700"
            data-testid="merge-history-error-message"
          >
            {error}
          </p>
          <button
            type="button"
            onClick={onDismiss}
            className="mt-2 text-sm font-medium text-error-700 hover:text-error-700 focus:outline-none focus:ring-2 focus:ring-error-500 focus:ring-offset-2 rounded px-1"
            aria-label={tAccessibility('dismissError')}
            data-testid="merge-history-error-dismiss-button"
          >
            {tCommon('dismiss')}
          </button>
        </div>
      </div>
    </div>
  );
};
