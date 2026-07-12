// SPDX-License-Identifier: EUPL-1.2
/**
 * MergeReviewPanel (Story 52.6)
 *
 * Embeddable panel that renders WHY a duplicate pair was flagged (a
 * per-field breakdown driven by Story 52.3's `field_scores`) and lets the
 * user star-pick primary values for multi-value fields before confirming
 * the merge (writes keep_together via the existing merge execute, plus a
 * pin per starred value) or dismissing the pair (writes keep_separate via
 * the existing `duplicateDirectClient.dismiss`).
 *
 * This component has no `isOpen`/`onClose` of its own — like
 * `SideBySideComparisonView`, it is meant to be embedded by a caller that
 * owns the surrounding `Dialog` (title, `DialogDescription`, focus trap,
 * Escape-to-close), e.g. the way `ManualMergeDialog` hosts
 * `SideBySideComparisonView` today.
 */
import React from 'react';
import { FaCheck, FaTimes } from 'react-icons/fa';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';
import { useMergeReviewState } from './hooks/useMergeReviewState';
import { MergeReviewFieldRow } from './components';
import { useTranslation } from '../../hooks';

interface MergeReviewPanelProps {
  group: DuplicateGroup;
  onConfirmed?: () => void;
  onDismissed?: () => void;
}

export const MergeReviewPanel: React.FC<MergeReviewPanelProps> = ({
  group,
  onConfirmed,
  onDismissed,
}) => {
  const { tDuplicates } = useTranslation();
  const {
    leftEntity,
    rightEntity,
    fieldComparisons,
    isValueStarred,
    toggleStar,
    isSubmitting,
    error,
    unsupportedGroupSize,
    handleConfirm,
    handleDismiss,
  } = useMergeReviewState({ group, onConfirmed, onDismissed });

  if (!leftEntity || !rightEntity) {
    return (
      <div role="alert" data-testid="merge-review-insufficient-entities">
        {tDuplicates('review.mergePanel.insufficientEntities')}
      </div>
    );
  }

  const confidencePercent = Math.round((group.confidence_score ?? 0) * 100);

  return (
    <section
      className="space-y-4"
      data-testid="merge-review-panel"
      aria-label={tDuplicates('review.mergePanel.title')}
    >
      <header>
        <h2 className="text-lg font-semibold" data-testid="merge-review-title">
          {tDuplicates('review.mergePanel.title')}
        </h2>
        <p
          className="text-sm text-muted-foreground"
          data-testid="merge-review-why-flagged"
        >
          {tDuplicates('review.mergePanel.whyFlagged')}
        </p>
        <div
          className="mt-1 flex items-center gap-3 text-sm text-muted-foreground"
          data-testid="merge-review-summary"
        >
          <span>
            {tDuplicates('comparison.confidence')}:{' '}
            <span className="font-medium">{confidencePercent}%</span>
          </span>
          {group.match_type && (
            <span data-testid="merge-review-match-type">
              {tDuplicates(`matchType.${group.match_type}`)}
            </span>
          )}
        </div>
      </header>

      <div
        className="overflow-x-auto rounded-lg border"
        data-testid="merge-review-table-container"
      >
        <table className="w-full border-collapse">
          <caption className="sr-only">
            {tDuplicates('review.mergePanel.tableCaption')}
          </caption>
          <thead>
            <tr className="border-b bg-muted/50">
              <th scope="col" className="p-3 text-left text-sm font-medium">
                {tDuplicates('review.mergePanel.fieldColumn')}
              </th>
              <th
                scope="col"
                className="p-3 text-left text-sm font-medium text-info-700 dark:text-info-400"
              >
                {leftEntity.name || tDuplicates('entityAPrimary')}
              </th>
              <th
                scope="col"
                className="p-3 text-left text-sm font-medium text-warning-600 dark:text-warning-400"
              >
                {rightEntity.name || tDuplicates('entityB')}
              </th>
              <th scope="col" className="p-3 text-left text-sm font-medium">
                {tDuplicates('review.mergePanel.matchColumn')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {fieldComparisons.map((comparison) => (
              <MergeReviewFieldRow
                key={comparison.fieldName}
                comparison={comparison}
                isValueStarred={isValueStarred}
                onToggleStar={toggleStar}
              />
            ))}
          </tbody>
        </table>
      </div>

      {unsupportedGroupSize && (
        <div
          role="alert"
          data-testid="merge-review-unsupported-group"
          className="rounded-md border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800 dark:border-warning-800 dark:bg-warning-900/20 dark:text-warning-300"
        >
          {tDuplicates('review.mergePanel.unsupportedGroupSize')}
        </div>
      )}

      {error && (
        <div
          role="alert"
          data-testid="merge-review-error"
          className="rounded-md border border-error-200 bg-error-50 p-3 text-sm text-error-800 dark:border-error-800 dark:bg-error-900/20 dark:text-error-300"
        >
          {tDuplicates(`review.mergePanel.errors.${error}`)}
        </div>
      )}

      <fieldset
        className="m-0 flex min-w-0 items-center justify-between border-0 border-t p-0 pt-4"
        aria-label={tDuplicates('review.mergePanel.actionsLabel')}
        data-testid="merge-review-actions"
      >
        <button
          type="button"
          onClick={handleDismiss}
          disabled={isSubmitting}
          className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          data-testid="merge-review-dismiss-button"
          aria-disabled={isSubmitting}
        >
          <FaTimes className="h-4 w-4" aria-hidden="true" />
          {tDuplicates('review.mergePanel.dismiss')}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isSubmitting || unsupportedGroupSize}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          data-testid="merge-review-confirm-button"
          aria-busy={isSubmitting}
          aria-disabled={isSubmitting || unsupportedGroupSize}
        >
          <FaCheck className="h-4 w-4" aria-hidden="true" />
          {isSubmitting
            ? tDuplicates('actions.merging')
            : tDuplicates('review.mergePanel.confirm')}
        </button>
      </fieldset>
    </section>
  );
};
