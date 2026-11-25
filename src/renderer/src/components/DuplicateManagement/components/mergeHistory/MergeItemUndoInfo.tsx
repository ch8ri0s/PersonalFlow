// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FaUndo } from 'react-icons/fa';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatDate } from './formatters';

interface MergeItemUndoInfoProps {
  merge: MergeHistory;
}

export const MergeItemUndoInfo: React.FC<MergeItemUndoInfoProps> = ({
  merge,
}) => {
  const { t } = useTranslation();
  if (!merge.is_undone || !merge.undone_at) {
    return null;
  }

  return (
    <div className="mt-3 p-2 rounded bg-muted/50 text-sm">
      <div className="flex items-center gap-2 text-muted-foreground">
        <FaUndo className="h-3 w-3" aria-hidden="true" />
        <span>
          {merge.undone_by
            ? t('duplicates.mergeHistory.item.undoneOnBy', {
                date: formatDate(merge.undone_at),
                user: merge.undone_by,
              })
            : t('duplicates.mergeHistory.item.undoneOn', {
                date: formatDate(merge.undone_at),
              })}
        </span>
      </div>
      {merge.undo_reason && (
        <div className="mt-1 text-muted-foreground">
          {t('duplicates.mergeHistory.item.undoReason', {
            reason: merge.undo_reason,
          })}
        </div>
      )}
    </div>
  );
};
