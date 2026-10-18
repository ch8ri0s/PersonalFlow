// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';
import { LoadingSpinner } from '../../../LoadingSpinner';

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
        <LoadingSpinner size="md" centered={false} decorative />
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
