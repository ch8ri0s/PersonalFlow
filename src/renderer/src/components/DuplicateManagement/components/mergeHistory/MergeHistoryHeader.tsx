// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

interface MergeHistoryHeaderProps {
  entityId?: string;
}

export const MergeHistoryHeader: React.FC<MergeHistoryHeaderProps> = ({
  entityId,
}) => {
  const { tDuplicates } = useTranslation();

  return (
    <div data-testid="merge-history-header">
      <h1 className="text-3xl font-bold tracking-tight">
        {tDuplicates('mergeHistory.title')}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {entityId
          ? tDuplicates('mergeHistory.descriptionForEntity')
          : tDuplicates('mergeHistory.descriptionGlobal')}
      </p>
    </div>
  );
};
