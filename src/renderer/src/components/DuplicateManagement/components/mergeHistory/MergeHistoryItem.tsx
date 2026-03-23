// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { MergeItemHeader } from './MergeItemHeader';
import { MergeItemDetails } from './MergeItemDetails';
import { MergeItemEntityInfo } from './MergeItemEntityInfo';
import { MergeItemUndoInfo } from './MergeItemUndoInfo';
import { MergeItemActions } from './MergeItemActions';

interface MergeHistoryItemProps {
  merge: MergeHistory;
  canUndo: boolean;
  onUndoClick: (mergeId: string) => void;
  onSelectMerge: (merge: MergeHistory) => void;
}

/**
 * Generate accessible label for the merge history item
 */
const getMergeAriaLabel = (merge: MergeHistory): string => {
  const date = new Date(merge.merged_at).toLocaleDateString();
  const status = merge.is_undone ? 'undone' : 'completed';
  const entityCount = merge.source_entity_ids?.length || 0;
  const targetName = merge.target_entity_name || 'unknown entity';
  return `Merge into ${targetName} from ${date}, status: ${status}, ${entityCount} entities merged. Press Enter to view details.`;
};

export const MergeHistoryItem: React.FC<MergeHistoryItemProps> = ({
  merge,
  canUndo,
  onUndoClick,
  onSelectMerge,
}) => {
  const handleUndoClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUndoClick(merge.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectMerge(merge);
    }
  };

  const fieldCount = merge.field_selections
    ? Object.keys(merge.field_selections).length
    : 0;

  const headingId = `merge-heading-${merge.id}`;

  return (
    <article
      onClick={() => onSelectMerge(merge)}
      onKeyDown={handleKeyDown}
      className="rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
      data-testid={`merge-history-item-${merge.id}`}
      role="button"
      tabIndex={0}
      aria-labelledby={headingId}
      aria-label={getMergeAriaLabel(merge)}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div id={headingId}>
            <MergeItemHeader merge={merge} />
          </div>
          <MergeItemDetails merge={merge} />
          <MergeItemEntityInfo merge={merge} />

          {fieldCount > 0 && (
            <div className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium">Fields merged:</span> {fieldCount}{' '}
              field{fieldCount !== 1 ? 's' : ''}
            </div>
          )}

          <MergeItemUndoInfo merge={merge} />
        </div>

        <div className="ml-4 flex items-center gap-2">
          <MergeItemActions
            mergeId={merge.id}
            isUndone={merge.is_undone}
            canUndo={canUndo}
            onUndoClick={handleUndoClick}
          />
        </div>
      </div>
    </article>
  );
};
