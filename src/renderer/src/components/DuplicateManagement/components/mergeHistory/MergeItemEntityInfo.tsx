// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatListWithEllipsis } from './formatters';
import { truncateId } from '../../../../utils/formatId';

interface MergeItemEntityInfoProps {
  merge: MergeHistory;
}

export const MergeItemEntityInfo: React.FC<MergeItemEntityInfoProps> = ({
  merge,
}) => {
  const { t } = useTranslation();
  const sourceDisplay = merge.source_entity_names
    ? formatListWithEllipsis(merge.source_entity_names, 3, (count) =>
        t('duplicates.mergeHistory.item.more', { count })
      )
    : merge.source_entity_ids.map((id) => truncateId(id)).join(', ');

  const targetDisplay =
    merge.target_entity_name || truncateId(merge.target_entity_id);

  return (
    <div className="mt-3 space-y-1 text-sm">
      <div className="text-muted-foreground">
        <span className="font-medium">
          {t('duplicates.mergeHistory.item.source')}
        </span>{' '}
        {sourceDisplay}
      </div>
      <div className="text-muted-foreground">
        <span className="font-medium">
          {t('duplicates.mergeHistory.item.mergedInto')}
        </span>{' '}
        {targetDisplay}
      </div>
    </div>
  );
};
