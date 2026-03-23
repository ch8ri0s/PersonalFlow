// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityCompletionSummary - Summary row for completed activities
 * Story 15.4 Task 3: Shows total duration, items processed count, and result context.
 */

import React from 'react';
import { useTranslation } from '../../hooks';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';

export interface ActivityCompletionSummaryProps {
  activity: ActivityItem;
}

function formatDuration(
  seconds: number,
  t: (key: string, params?: Record<string, unknown>) => string
): string {
  if (seconds < 60)
    return t('activity.detail.seconds', { count: Math.round(seconds) });
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (s === 0) return t('activity.detail.minutes', { count: m });
  return t('activity.detail.minutesSeconds', { minutes: m, seconds: s });
}

function getResultContext(
  activity: ActivityItem,
  t: (key: string, params?: Record<string, unknown>) => string
): string | null {
  const ctx = activity.context;
  if (!ctx) return null;

  const suggestionsCreated = (ctx.suggestionsCreated ??
    ctx.suggestions_created) as number | undefined;
  if (suggestionsCreated != null && suggestionsCreated > 0) {
    return t('activity.createdSuggestions', { count: suggestionsCreated });
  }

  const contactsCreated = (ctx.contactsCreated ?? ctx.contacts_created) as
    | number
    | undefined;
  if (contactsCreated != null && contactsCreated > 0) {
    return t('activity.createdContacts', { count: contactsCreated });
  }

  const contactsImported = (ctx.contactsImported ?? ctx.contacts_imported) as
    | number
    | undefined;
  if (contactsImported != null && contactsImported > 0) {
    return t('activity.importedContacts', { count: contactsImported });
  }

  return null;
}

export const ActivityCompletionSummary: React.FC<
  ActivityCompletionSummaryProps
> = ({ activity }) => {
  const { t } = useTranslation();

  if (activity.status !== 'completed') return null;

  // Calculate total duration
  let durationText: string | null = null;
  if (activity.startedAt && activity.completedAt) {
    const diffMs =
      new Date(activity.completedAt).getTime() -
      new Date(activity.startedAt).getTime();
    const seconds = Math.max(0, Math.round(diffMs / 1000));
    durationText = t('activity.detail.completedIn', {
      duration: formatDuration(seconds, t),
    });
  }

  const itemsText =
    activity.itemsTotal > 0
      ? t('activity.detail.itemsProcessed', { count: activity.itemsProcessed })
      : null;

  const resultContext = getResultContext(activity, t);

  if (!durationText && !itemsText && !resultContext) return null;

  return (
    <div className="mt-2 pt-2 border-t border-border/50 space-y-0.5">
      {durationText && (
        <p className="text-xs text-muted-foreground">{durationText}</p>
      )}
      {itemsText && (
        <p className="text-xs text-muted-foreground">{itemsText}</p>
      )}
      {resultContext && (
        <p className="text-xs text-foreground font-medium">{resultContext}</p>
      )}
    </div>
  );
};
