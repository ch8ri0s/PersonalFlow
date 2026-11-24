// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityFailedDetails — the status row of a failed activity card: the error
 * text, Dismiss and Retry. DW-321: a consent-stopped card hides Retry while
 * `consent.retryBlocked`, and gives the truncated consent message in full to
 * pointer users (`title`) and assistive tech (`aria-describedby`).
 */
import React, { useId } from 'react';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';
import { activityErrorMessage } from './activityErrorMessage';

/**
 * DW-321 — what a consent-stopped card needs: the consent message, whether
 * Retry is hidden, and (Gmail-sourced only) the consent re-read the card's
 * consent row triggers.
 */
export interface ActivityConsentState {
  message: string;
  retryBlocked: boolean;
  onConsentChange?: () => void;
}

export const ActivityFailedDetails: React.FC<{
  activity: ActivityItem;
  consent: ActivityConsentState | null;
  onCancel: (id: string) => void;
  onRetry?: (id: string) => void;
  onDismiss?: (id: string) => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}> = ({ activity, consent, onCancel, onRetry, onDismiss, t }) => {
  const descriptionId = useId();
  const message = consent?.message ?? activityErrorMessage(activity, t);
  return (
    <div className="flex items-center justify-between w-full">
      {/* The row truncates: a consent message is also given in full to
          pointer users (title) and assistive tech (aria-describedby). */}
      <span
        className="text-xs text-error-500 truncate flex-1"
        title={consent ? message : undefined}
        aria-describedby={consent ? descriptionId : undefined}
      >
        {message}
      </span>
      {consent && (
        <span id={descriptionId} className="sr-only">
          {message}
        </span>
      )}
      <div className="flex items-center gap-1 ml-2 shrink-0">
        {onDismiss && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(activity.id);
            }}
            className="text-xs text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded px-1"
            aria-label={`${t('activity.dismiss')} ${activity.title}`}
          >
            {t('activity.dismiss')}
          </button>
        )}
        {!consent?.retryBlocked && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              (onRetry ?? onCancel)(activity.id);
            }}
            className="text-xs text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded px-1"
            aria-label={`${t('activity.retry')} ${activity.title}`}
          >
            {t('activity.retry')}
          </button>
        )}
      </div>
    </div>
  );
};
