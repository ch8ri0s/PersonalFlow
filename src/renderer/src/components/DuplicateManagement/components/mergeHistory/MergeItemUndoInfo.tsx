// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaUndo } from 'react-icons/fa';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatDate } from './formatters';

interface MergeItemUndoInfoProps {
  merge: MergeHistory;
}

export const MergeItemUndoInfo: React.FC<MergeItemUndoInfoProps> = ({
  merge,
}) => {
  if (!merge.is_undone || !merge.undone_at) {
    return null;
  }

  return (
    <div className="mt-3 p-2 rounded bg-muted/50 text-sm">
      <div className="flex items-center gap-2 text-muted-foreground">
        <FaUndo className="h-3 w-3" />
        <span>
          Undone on {formatDate(merge.undone_at)}
          {merge.undone_by && ` by ${merge.undone_by}`}
        </span>
      </div>
      {merge.undo_reason && (
        <div className="mt-1 text-muted-foreground">
          Reason: {merge.undo_reason}
        </div>
      )}
    </div>
  );
};
