// SPDX-License-Identifier: EUPL-1.2
/**
 * WhatToFixContact — Story 49.5. One contact of the "What to Fix" list with
 * its open gaps, rendered by the 49.3 `ProfileGapItem` (orphan groups the
 * other gaps under it, as on the profile) with the 49.4 dismiss and snooze
 * controls. The list owns the disposition writes and their Undo bar, so Undo
 * outlives the row. When a gap resolves, focus moves to the row's next gap,
 * as in the 49.3 panel. A failed action or recompute keeps the gaps on screen
 * with an error next to them (AC8).
 */
import React, { useCallback, useId, useMemo, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription, Button } from '../../ui';
import { useTranslation } from 'react-i18next';
import type {
  GapReviewItemView,
  GapSignalView,
  GapType,
} from '../../ipc/operations/intelligenceOperations';
import { ProfileGapItem } from './ProfileGapItem';
import type { GapDispositionHandlers } from './ProfileGapDispositionControls';
import { groupGaps } from './gapPresentation';
import { useGapFocusKeeper } from './useGapFocusKeeper';

interface WhatToFixContactProps {
  item: GapReviewItemView;
  displayName: string;
  onOpenContact: (entityId: string) => void;
  onAction: (entityId: string, gapType: GapType) => void;
  onDismiss: (entityId: string, displayName: string, gapType: GapType) => void;
  onSnooze: (
    entityId: string,
    displayName: string,
    gapType: GapType,
    days: number
  ) => void;
  /** The gap whose disposition write is in flight anywhere on the list. */
  pendingGap: GapType | null;
  onRetryRecompute: (entityId: string) => void;
  /** The gap whose action could not open, if any. */
  failedAction: GapType | null;
  recomputeFailed: boolean;
}

export const WhatToFixContact: React.FC<WhatToFixContactProps> = ({
  item,
  displayName,
  onOpenContact,
  onAction,
  onDismiss,
  onSnooze,
  pendingGap,
  onRetryRecompute,
  failedAction,
  recomputeFailed,
}) => {
  const { t } = useTranslation();
  const nameId = useId();
  const nameRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const { entityId } = item;

  const dispositions = useMemo<GapDispositionHandlers>(
    () => ({
      onDismiss: (gapType) => onDismiss(entityId, displayName, gapType),
      onSnooze: (gapType, days) =>
        onSnooze(entityId, displayName, gapType, days),
      pendingGap,
    }),
    [entityId, displayName, onDismiss, onSnooze, pendingGap]
  );

  const handleAction = useCallback(
    (gapType: GapType) => onAction(entityId, gapType),
    [entityId, onAction]
  );

  const { top, nested } = groupGaps(item.gaps);
  const order = [...top, ...nested].map((g) => g.gapType);
  const { registerAction, onActionFocus, onActionBlur } = useGapFocusKeeper({
    order,
    headingRef: nameRef,
    panelRef: rowRef,
  });

  const renderGap = (gap: GapSignalView, children?: React.ReactNode) => (
    <ProfileGapItem
      key={`${entityId}-${gap.gapType}`}
      gap={gap}
      onAction={handleAction}
      registerAction={registerAction}
      onActionFocus={onActionFocus}
      onActionBlur={onActionBlur}
      dispositions={dispositions}
    >
      {children}
    </ProfileGapItem>
  );

  const nestedList =
    nested.length > 0 ? (
      <ul
        className="ml-7 mt-2 border-l pl-3"
        aria-label={t('gaps.nestedLabel')}
      >
        {nested.map((gap) => renderGap(gap))}
      </ul>
    ) : undefined;

  return (
    <li
      ref={rowRef}
      className="px-4 py-3"
      aria-labelledby={nameId}
      data-testid={`what-to-fix-item-${entityId}`}
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          id={nameId}
          ref={nameRef}
          onClick={() => onOpenContact(entityId)}
          className="truncate text-left text-sm font-medium text-foreground hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-action-primary rounded-sm"
          data-testid={`what-to-fix-open-${entityId}`}
        >
          {displayName}
        </button>
        <span className="shrink-0 text-xs text-muted-foreground">
          {t('gaps.review.gapCount', { count: item.gaps.length })}
        </span>
      </div>

      {recomputeFailed && (
        <Alert
          className="mt-2"
          data-testid={`what-to-fix-recompute-error-${entityId}`}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{t('gaps.review.recomputeError')}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onRetryRecompute(entityId)}
              aria-label={t('gaps.review.recomputeRetry', {
                name: displayName,
              })}
            >
              {t('gaps.retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {failedAction && (
        <Alert
          className="mt-2"
          data-testid={`what-to-fix-action-error-${entityId}`}
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>
            {t('gaps.review.actionError', {
              gap: t(`gaps.${failedAction}.label`),
            })}
          </AlertDescription>
        </Alert>
      )}

      <ul
        className="mt-2"
        aria-label={t('gaps.review.contactGaps', { name: displayName })}
      >
        {top.map((gap) =>
          renderGap(gap, gap.gapType === 'orphan' ? nestedList : undefined)
        )}
      </ul>
    </li>
  );
};
