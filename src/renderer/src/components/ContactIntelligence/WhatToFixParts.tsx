// SPDX-License-Identifier: EUPL-1.2
/**
 * WhatToFixParts — Story 49.5. The pieces of the "What to Fix" list around
 * its rows: the live region, the load states, the list-level disposition
 * notice (so Undo survives a row leaving), pagination and the hosted 49.3
 * edit dialogs.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, Button } from '../../ui';
import { LoadingSpinner } from '../LoadingSpinner';
import { ContactModal } from '../ContactModal';
import { LinkCompanyDialog } from '../ContactDetail/LinkCompanyDialog';
import type { GapType } from '../../ipc/operations/intelligenceOperations';
import { announceKeys } from './gapPresentation';
import { GapDispositionNotice } from './GapDispositionNotice';
import type {
  GapReviewAnnouncement,
  GapReviewDelta,
  UseGapReviewResult,
} from './hooks/useGapReview';
import type { UseGapReviewActionsResult } from './hooks/useGapReviewActions';
import type { UseReviewDispositionsResult } from './hooks/useReviewDispositions';

type Translate = ReturnType<typeof useTranslation>['t'];

function deltaMessage(t: Translate, delta: GapReviewDelta): string {
  const label = (gap: GapType) => t(`gaps.${gap}.label`);
  const keys = announceKeys(delta.cause);
  const name = delta.displayName ?? t('gaps.review.unnamed');
  const changes = [
    ...delta.resolved.map((gap) => t(keys.resolved, { gap: label(gap) })),
    ...delta.appeared.map((gap) => t(keys.appeared, { gap: label(gap) })),
  ].join('. ');
  const message = t('gaps.review.announce.contact', { name, changes });
  return delta.left
    ? `${message}. ${t('gaps.review.announce.left', { name })}`
    : message;
}

/** Sets text after mount and keys it on the sequence, as the 49.3 panel does. */
export const ReviewLiveRegion: React.FC<{
  announcement: GapReviewAnnouncement | null;
}> = ({ announcement }) => {
  const { t } = useTranslation();
  const [live, setLive] = useState({ key: 0, text: '' });
  useEffect(() => {
    if (!announcement) return;
    setLive({
      key: announcement.sequence,
      text: announcement.deltas.map((d) => deltaMessage(t, d)).join('. '),
    });
  }, [announcement, t]);
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="what-to-fix-live"
    >
      <span key={live.key}>{live.text}</span>
    </div>
  );
};

/** Loading, error with retry, or the all-clear (only on a successful empty page). */
export const ReviewStatusNotice: React.FC<{
  review: UseGapReviewResult;
}> = ({ review }) => {
  const { t } = useTranslation();
  const retry = (testId: string, label: string) => (
    <AlertDescription className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={review.refetch}
        data-testid={testId}
      >
        {t('gaps.retry')}
      </Button>
    </AlertDescription>
  );
  if (review.status === 'loading') {
    return (
      <div
        className="flex items-center py-4"
        role="status"
        data-testid="what-to-fix-loading"
      >
        <LoadingSpinner size="sm" centered={false} />
        <span className="ml-2 text-sm text-muted-foreground">
          {t('gaps.review.loading')}
        </span>
      </div>
    );
  }
  if (review.status === 'error') {
    return (
      <Alert data-testid="what-to-fix-error">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        {retry('what-to-fix-retry', t('gaps.review.error'))}
      </Alert>
    );
  }
  if (review.pageError) {
    return (
      <Alert className="mb-2" data-testid="what-to-fix-page-error">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        {retry('what-to-fix-page-retry', t('gaps.review.pageError'))}
      </Alert>
    );
  }
  if (review.items.length > 0) return null;
  return (
    <p
      className="flex items-center gap-2 py-2 text-sm"
      data-testid="what-to-fix-all-clear"
    >
      <CircleCheck
        className="h-4 w-4 text-[var(--color-success-600)]"
        aria-hidden="true"
      />
      {t('gaps.review.allClear')}
    </p>
  );
};

/** The 49.4 Undo bar and write error, held by the list and named per contact. */
export const ReviewDispositionNotice: React.FC<{
  dispositions: UseReviewDispositionsResult;
  onUndo: () => void;
}> = ({ dispositions, onUndo }) => {
  const { lastAction, failure, pending, closeNotice } = dispositions;
  const notices = [
    failure && { kind: 'failure', outcome: failure },
    lastAction && { kind: 'undo', outcome: lastAction },
  ].filter((n) => n !== null);
  return (
    <>
      {notices.map(({ kind, outcome }) => (
        <div
          key={`${kind}-${outcome.entityId}`}
          data-testid={`what-to-fix-notice-${outcome.entityId}`}
        >
          <p className="mb-1 text-xs font-medium">{outcome.displayName}</p>
          <GapDispositionNotice
            lastAction={kind === 'undo' ? outcome : null}
            failure={kind === 'failure' ? outcome : null}
            busy={pending !== null}
            onUndo={onUndo}
            onClose={closeNotice}
          />
        </div>
      ))}
    </>
  );
};

export const ReviewPagination: React.FC<{
  page: number;
  pageCount: number;
  busy: boolean;
  onGoTo: (page: number) => void;
}> = ({ page, pageCount, busy, onGoTo }) => {
  const { t } = useTranslation();
  if (pageCount <= 1) return null;
  return (
    <nav
      aria-label={t('gaps.review.pagination')}
      aria-busy={busy}
      className="mt-3 flex items-center justify-between gap-2"
      data-testid="what-to-fix-pagination"
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy || page <= 1}
        onClick={() => onGoTo(page - 1)}
        data-testid="what-to-fix-previous"
      >
        {t('gaps.review.previous')}
      </Button>
      <span
        className="text-xs text-muted-foreground"
        data-testid="what-to-fix-page"
      >
        {t('gaps.review.pageOf', { page, count: pageCount })}
      </span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy || page >= pageCount}
        onClick={() => onGoTo(page + 1)}
        data-testid="what-to-fix-next"
      >
        {t('gaps.review.next')}
      </Button>
    </nav>
  );
};

/** The 49.3 edit controls, hosted for the selected contact. */
export const ReviewDialogs: React.FC<{
  actions: UseGapReviewActionsResult;
}> = ({ actions }) => {
  const { t } = useTranslation();
  const translate = useCallback(
    (key: string, options?: Record<string, unknown>) => t(key, options),
    [t]
  );
  return (
    <>
      {actions.edit && (
        <ContactModal
          mode="update"
          open
          displayMode="simple"
          contactId={actions.edit.contactId}
          focusField={actions.edit.focusField}
          onCloseAutoFocus={actions.handleDialogCloseAutoFocus}
          onOpenChange={(open) => {
            if (!open) actions.closeEdit();
          }}
          onSubmit={actions.completeEdit}
          initialData={actions.edit.initialData}
        />
      )}
      <LinkCompanyDialog
        open={actions.linkCompanyFor !== null}
        onOpenChange={actions.setLinkCompanyOpen}
        contactId={actions.linkCompanyFor ?? ''}
        onLinked={actions.completeLink}
        onCloseAutoFocus={actions.handleDialogCloseAutoFocus}
        t={translate}
      />
    </>
  );
};
