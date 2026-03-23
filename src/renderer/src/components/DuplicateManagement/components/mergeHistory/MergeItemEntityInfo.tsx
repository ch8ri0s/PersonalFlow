// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatEntityNames } from './formatters';
import { truncateId } from '../../../../utils/formatId';

interface MergeItemEntityInfoProps {
  merge: MergeHistory;
}

export const MergeItemEntityInfo: React.FC<MergeItemEntityInfoProps> = ({
  merge,
}) => {
  const sourceDisplay = merge.source_entity_names
    ? formatEntityNames(merge.source_entity_names)
    : merge.source_entity_ids.map((id) => truncateId(id)).join(', ');

  const targetDisplay =
    merge.target_entity_name || truncateId(merge.target_entity_id);

  return (
    <div className="mt-3 space-y-1 text-sm">
      <div className="text-muted-foreground">
        <span className="font-medium">Source:</span> {sourceDisplay}
      </div>
      <div className="text-muted-foreground">
        <span className="font-medium">Merged into:</span> {targetDisplay}
      </div>
    </div>
  );
};
