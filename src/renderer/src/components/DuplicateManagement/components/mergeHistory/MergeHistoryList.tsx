// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { MergeHistoryItem } from './MergeHistoryItem';

interface MergeHistoryListProps {
  merges: MergeHistory[];
  includeUndone: boolean;
  undoChecks: Record<string, boolean>;
  onUndoClick: (mergeId: string) => void;
  onSelectMerge: (merge: MergeHistory) => void;
}

export const MergeHistoryList: React.FC<MergeHistoryListProps> = ({
  merges,
  includeUndone,
  undoChecks,
  onUndoClick,
  onSelectMerge,
}) => {
  const filteredMerges = merges.filter(
    (merge) => includeUndone || !merge.is_undone
  );

  return (
    <div className="space-y-4" data-testid="merge-history-list">
      {filteredMerges.map((merge) => (
        <MergeHistoryItem
          key={merge.id}
          merge={merge}
          canUndo={undoChecks[merge.id] ?? false}
          onUndoClick={onUndoClick}
          onSelectMerge={onSelectMerge}
        />
      ))}
    </div>
  );
};
