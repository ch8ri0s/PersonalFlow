// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatEntityIds } from './formatters';

interface MergeItemEntityInfoProps {
  merge: MergeHistory;
}

export const MergeItemEntityInfo: React.FC<MergeItemEntityInfoProps> = ({
  merge,
}) => {
  return (
    <div className="mt-3 space-y-1 text-sm">
      <div className="text-muted-foreground">
        <span className="font-medium">Source entities:</span>{' '}
        {formatEntityIds(merge.source_entity_ids)}
      </div>
      <div className="text-muted-foreground">
        <span className="font-medium">Target entity:</span>{' '}
        {merge.target_entity_id}
      </div>
    </div>
  );
};
