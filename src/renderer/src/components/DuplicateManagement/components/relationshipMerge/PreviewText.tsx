// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { RelationshipMergeStrategy } from '../../../../../../contracts/dedup/merge-operations.contract';
import type { RelationshipCounts } from './types';

interface PreviewTextProps {
  strategy: RelationshipMergeStrategy;
  counts: RelationshipCounts;
  label: string;
}

export const PreviewText: React.FC<PreviewTextProps> = ({
  strategy,
  counts,
  label,
}) => {
  const totalCount = counts.primary + counts.duplicate;
  const labelLowercase = label.toLowerCase();

  if (totalCount === 0) {
    return null;
  }

  return (
    <div className="mt-3 text-xs text-muted-foreground bg-muted/50 rounded p-2">
      {strategy === 'merge_all' && (
        <span>
          Will keep up to {totalCount} unique {labelLowercase}
        </span>
      )}
      {strategy === 'keep_primary' && (
        <span>
          Will keep {counts.primary} {labelLowercase} from primary entity
          {counts.duplicate > 0 &&
            `, removing ${counts.duplicate} from duplicate`}
        </span>
      )}
      {strategy === 'manual' && (
        <span>You will select which {labelLowercase} to keep</span>
      )}
    </div>
  );
};
