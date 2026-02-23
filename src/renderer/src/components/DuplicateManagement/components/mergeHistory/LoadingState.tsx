// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

/**
 * Loading state component for merge history
 */
export const LoadingState: React.FC = () => {
  const { tDuplicates } = useTranslation();

  return (
    <div
      className="flex h-48 items-center justify-center"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="merge-history-loading"
    >
      <div className="text-center">
        <div
          className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent"
          aria-hidden="true"
        />
        <p
          className="mt-4 text-sm text-muted-foreground"
          data-testid="merge-history-loading-text"
        >
          {tDuplicates('mergeHistory.loadingHistory')}
        </p>
      </div>
    </div>
  );
};
