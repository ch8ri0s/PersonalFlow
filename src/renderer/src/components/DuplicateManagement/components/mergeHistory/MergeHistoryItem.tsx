// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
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

export const MergeHistoryItem: React.FC<MergeHistoryItemProps> = ({
  merge,
  canUndo,
  onUndoClick,
  onSelectMerge,
}) => {
  const { t } = useTranslation();
  const handleUndoClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUndoClick(merge.id);
  };

  const fieldCount = merge.field_selections
    ? Object.keys(merge.field_selections).length
    : 0;

  // One accessible name for the card's button: status and counts included, which the
  // visible heading alone does not carry.
  const ariaLabel = t(
    merge.is_undone
      ? 'duplicates.mergeHistory.item.ariaUndone'
      : 'duplicates.mergeHistory.item.ariaCompleted',
    {
      name:
        merge.target_entity_name ||
        t('duplicates.mergeHistory.item.unknownEntity'),
      date: new Date(merge.merged_at).toLocaleDateString(),
      count: merge.source_entity_ids?.length || 0,
    }
  );

  return (
    <article
      className="relative rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30"
      data-testid={`merge-history-item-${merge.id}`}
    >
      {/* The whole card opens the merge: a real button stretched over it,
          with Undo raised above so the two never nest. */}
      <button
        type="button"
        onClick={() => onSelectMerge(merge)}
        aria-label={ariaLabel}
        className="absolute inset-0 rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        data-testid={`merge-history-open-${merge.id}`}
      />
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <MergeItemHeader merge={merge} />
          <MergeItemDetails merge={merge} />
          <MergeItemEntityInfo merge={merge} />

          {fieldCount > 0 && (
            <div className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium">
                {t('duplicates.mergeHistory.fieldsMerged')}:
              </span>{' '}
              {t('duplicates.mergeHistory.fields', { count: fieldCount })}
            </div>
          )}

          <MergeItemUndoInfo merge={merge} />
        </div>

        <div className="relative z-10 ml-4 flex items-center gap-2">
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
