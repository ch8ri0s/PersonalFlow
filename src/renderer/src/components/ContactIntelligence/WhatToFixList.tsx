// SPDX-License-Identifier: EUPL-1.2
/**
 * WhatToFixList — Story 49.5. The prioritized, paginated "What to Fix" list:
 * contacts with open gaps, highest severity first, 50 per page, from one
 * backend pass (`useGapReview`). It is a tab of the Re-check Queue page, not a
 * queue of its own (AC9).
 *
 * Inline actions open the same controls as the 49.3 Profile Gaps panel for
 * the selected contact; the page hosts those dialogs. After an action, a
 * disposition or a `kg:change`, those contacts are recomputed in one load and
 * the live region announces only what changed for them (AC7).
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { WhatToFixContact } from './WhatToFixContact';
import {
  ReviewDialogs,
  ReviewDispositionNotice,
  ReviewLiveRegion,
  ReviewPagination,
  ReviewStatusNotice,
} from './WhatToFixParts';
import { useGapReview } from './hooks/useGapReview';
import { useGapReviewActions } from './hooks/useGapReviewActions';
import { useReviewDispositions } from './hooks/useReviewDispositions';

/**
 * When the focused row unmounts (its contact left the list), focus falls to
 * <body>; send it to the heading. Only then: never when focus is still in the
 * list, nor after the user moved focus away (a blur to nothing whose target
 * is still in the document).
 */
function useListFocusKeeper(
  itemsKey: string,
  headingRef: React.RefObject<HTMLHeadingElement | null>
) {
  const lastFocused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const last = lastFocused.current;
    if (last && !last.isConnected && document.activeElement === document.body) {
      lastFocused.current = null;
      headingRef.current?.focus();
    }
  }, [itemsKey, headingRef]);
  return {
    onFocus: (event: React.FocusEvent) => {
      lastFocused.current = event.target;
    },
    onBlur: (event: React.FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      const target = event.target;
      if (next) {
        if (!event.currentTarget.contains(next)) lastFocused.current = null;
        return;
      }
      // Removal also blurs to nothing; only a target still attached means
      // the user left.
      setTimeout(() => {
        if (target.isConnected && lastFocused.current === target) {
          lastFocused.current = null;
        }
      }, 0);
    },
  };
}

interface WhatToFixListProps {
  /** Page to open on, from the URL. */
  initialPage?: number;
  /** Reports the page shown, so the URL can keep it. */
  onPageChange?: (page: number) => void;
}

export const WhatToFixList: React.FC<WhatToFixListProps> = ({
  initialPage,
  onPageChange,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const review = useGapReview({ initialPage, onPageChange });
  const { items, page, pageSize, totalContacts, status, requestRecompute } =
    review;

  const focusHeading = useCallback(() => headingRef.current?.focus(), []);
  const actions = useGapReviewActions({
    onCompleted: requestRecompute,
    fallbackFocus: focusHeading,
  });
  const dispositions = useReviewDispositions(requestRecompute);
  const { clearFailure } = actions;
  useEffect(() => {
    for (const id of review.settled?.ids ?? []) clearFailure(id);
  }, [review.settled, clearFailure]);

  const focusKeeper = useListFocusKeeper(
    items.map((i) => i.entityId).join('|'),
    headingRef
  );
  const openContact = useCallback(
    (entityId: string) => navigate(`/contacts/${entityId}`),
    [navigate]
  );
  const handleUndo = useCallback(async () => {
    if (await dispositions.undo()) headingRef.current?.focus();
  }, [dispositions]);

  return (
    <section aria-labelledby={headingId} data-testid="what-to-fix">
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="mb-1 flex items-center text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        data-testid="what-to-fix-heading"
      >
        <ListChecks className="mr-2 h-4 w-4" aria-hidden="true" />
        {t('gaps.review.title')}
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        {t('gaps.review.description')}
      </p>
      <ReviewLiveRegion announcement={review.announcement} />
      <ReviewDispositionNotice
        dispositions={dispositions}
        onUndo={() => void handleUndo()}
      />
      <ReviewStatusNotice review={review} />

      {status === 'ready' && items.length > 0 && (
        <>
          <p
            className="mb-2 text-xs text-muted-foreground"
            data-testid="what-to-fix-total"
          >
            {t('gaps.review.total', { count: totalContacts })}
          </p>
          <ul
            aria-labelledby={headingId}
            aria-busy={review.busy}
            className="divide-y divide-border rounded-[var(--radius-md)] border border-border"
            data-testid="what-to-fix-list"
            onFocus={focusKeeper.onFocus}
            onBlur={focusKeeper.onBlur}
          >
            {items.map((item) => (
              <WhatToFixContact
                key={item.entityId}
                item={item}
                displayName={item.displayName ?? t('gaps.review.unnamed')}
                onOpenContact={openContact}
                onAction={actions.runAction}
                onDismiss={dispositions.dismiss}
                onSnooze={dispositions.snooze}
                pendingGap={dispositions.pending?.gapType ?? null}
                onRetryRecompute={requestRecompute}
                failedAction={
                  actions.failedAction?.entityId === item.entityId
                    ? actions.failedAction.gapType
                    : null
                }
                recomputeFailed={review.recomputeFailed.has(item.entityId)}
              />
            ))}
          </ul>
          <ReviewPagination
            page={page}
            pageCount={Math.max(1, Math.ceil(totalContacts / pageSize))}
            busy={review.busy}
            onGoTo={review.goToPage}
          />
        </>
      )}

      <ReviewDialogs actions={actions} />
    </section>
  );
};

export default WhatToFixList;
