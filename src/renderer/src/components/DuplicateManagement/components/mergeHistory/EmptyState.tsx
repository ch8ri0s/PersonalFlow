// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaClock } from 'react-icons/fa';
import { useTranslation } from '../../../../hooks';

interface EmptyStateProps {
  entityId?: string;
}

/**
 * Empty state component when no merge history exists
 */
export const EmptyState: React.FC<EmptyStateProps> = ({ entityId }) => {
  const { tDuplicates } = useTranslation();
  const headingId = 'merge-history-empty-heading';
  const descriptionId = 'merge-history-empty-description';

  return (
    <section
      className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed p-8 text-center"
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      data-testid="merge-history-empty"
    >
      <FaClock
        className="h-12 w-12 text-muted-foreground mb-4"
        aria-hidden="true"
      />
      <h2
        id={headingId}
        className="text-lg font-medium"
        data-testid="merge-history-empty-title"
      >
        {tDuplicates('mergeHistory.noHistory')}
      </h2>
      <p
        id={descriptionId}
        className="text-sm text-muted-foreground mt-2"
        data-testid="merge-history-empty-description"
      >
        {entityId
          ? tDuplicates('mergeHistory.noHistoryForEntity')
          : tDuplicates('mergeHistory.noHistoryGlobal')}
      </p>
    </section>
  );
};
