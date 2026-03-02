// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';
import { formatDate } from './helpers';
import { useTranslation } from '../../../../hooks';

interface UndoMergeDetailsProps {
  merge: MergeHistory;
}

/**
 * Displays details about the merge operation being undone
 * Shows entity type, timestamps, user, strategy, and count
 */
export const UndoMergeDetails: React.FC<UndoMergeDetailsProps> = ({
  merge,
}) => {
  const { tDuplicates, tAccessibility } = useTranslation();
  const headingId = 'undo-merge-details-heading';
  const entityCount = merge.source_entity_ids.length;

  return (
    <section
      className="space-y-2 text-sm"
      aria-labelledby={headingId}
      data-testid="undo-merge-details"
    >
      <h3
        id={headingId}
        className="font-medium"
        data-testid="undo-merge-details-heading"
      >
        {tDuplicates('undo.mergeDetails')}
      </h3>
      <dl
        className="grid grid-cols-2 gap-2 text-muted-foreground"
        aria-label={tAccessibility('mergeDetails')}
        data-testid="undo-merge-details-list"
      >
        <dt>{tDuplicates('undo.entityType')}</dt>
        <dd
          className="font-medium text-foreground"
          data-testid="undo-merge-entity-type"
        >
          {merge.source_entity_type}
        </dd>
        {merge.target_entity_name && (
          <>
            <dt>{tDuplicates('undo.mergedInto')}</dt>
            <dd
              className="font-medium text-foreground"
              data-testid="undo-merge-target-name"
            >
              {merge.target_entity_name}
            </dd>
          </>
        )}
        <dt>{tDuplicates('undo.mergedAt')}</dt>
        <dd
          className="font-medium text-foreground"
          data-testid="undo-merge-date"
        >
          <time dateTime={merge.merged_at}>{formatDate(merge.merged_at)}</time>
        </dd>
        <dt>{tDuplicates('undo.mergedBy')}</dt>
        <dd
          className="font-medium text-foreground"
          data-testid="undo-merge-user"
        >
          {merge.merged_by || tDuplicates('undo.unknown')}
        </dd>
        <dt>{tDuplicates('undo.strategy')}</dt>
        <dd
          className="font-medium text-foreground capitalize"
          data-testid="undo-merge-strategy"
        >
          {merge.merge_strategy.replace('_', ' ')}
        </dd>
        <dt>{tDuplicates('undo.entitiesMerged')}</dt>
        <dd
          className="font-medium text-foreground"
          data-testid="undo-merge-count"
        >
          {entityCount}
        </dd>
      </dl>
    </section>
  );
};
