// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { getStatusBadgeConfig, getStrategyBadgeConfig } from './formatters';

interface MergeItemHeaderProps {
  merge: MergeHistory;
}

export const MergeItemHeader: React.FC<MergeItemHeaderProps> = ({ merge }) => {
  const statusConfig = getStatusBadgeConfig(merge);
  const strategyConfig = getStrategyBadgeConfig(merge.merge_strategy);

  const title = merge.target_entity_name
    ? `${merge.source_entity_type} Merge: ${merge.target_entity_name}`
    : `${merge.source_entity_type} Merge`;

  return (
    <div className="flex items-center gap-3 mb-2">
      <h3 className="text-lg font-medium">{title}</h3>
      <span className={statusConfig.className}>
        <statusConfig.Icon className="mr-1 h-3 w-3" />
        {statusConfig.label}
      </span>
      <span className={strategyConfig.className}>{strategyConfig.label}</span>
    </div>
  );
};
