// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaClock, FaUser } from 'react-icons/fa';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatDate } from './formatters';

interface MergeItemDetailsProps {
  merge: MergeHistory;
}

export const MergeItemDetails: React.FC<MergeItemDetailsProps> = ({
  merge,
}) => {
  return (
    <div className="flex items-center gap-4 text-sm text-muted-foreground">
      <span className="flex items-center gap-1">
        <FaClock className="h-3 w-3" />
        {formatDate(merge.merged_at)}
      </span>
      <span>•</span>
      <span className="flex items-center gap-1">
        <FaUser className="h-3 w-3" />
        {merge.merged_by || 'Unknown user'}
      </span>
      <span>•</span>
      <span>{merge.source_entity_ids.length} entities merged</span>
    </div>
  );
};
