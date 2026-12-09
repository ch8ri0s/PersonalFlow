// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityCard - Individual activity display card with expand/collapse
 * Story 15.2 Task 2 + Story 15.4 Task 4: Shows running/completed/failed/cancelled
 * workflow states with Radix Collapsible for expandable detail section.
 */

import React, { useState } from 'react';
import {
  Loader2,
  CheckCircle2,
  XCircle,
  MinusCircle,
  ChevronRight,
} from 'lucide-react';
import { useTranslation } from '../../hooks';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from '../../ui/shadcn/collapsible';
import { StageIndicators } from './StageIndicators';
import { ActivityDetailPanel } from './ActivityDetailPanel';
import { cn } from '../../lib/utils';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';
import type { StageTimestamp } from './ActivityStepList';
import {
  activityConsentMessage,
  activityStepFailureText,
} from './activityErrorMessage';
import {
  ActivityFailedDetails,
  type ActivityConsentState,
} from './ActivityFailedDetails';
import { ActivityConsentActions } from './ActivityConsentActions';
import {
  isGmailSourcedWorkflow,
  useGmailConsentRetry,
} from './useGmailConsentRetry';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';

// ── Artifact link mapping ───────────────────────────────────────────────────

function getArtifactLink(
  activity: ActivityItem
): { count: number; i18nKey: string; path: string } | null {
  const ctx = activity.context;
  if (!ctx) return null;

  if (
    activity.workflowType === 'gmail_scan' ||
    activity.workflowType === 'suggestion_pipeline'
  ) {
    const count = (ctx.suggestionsCreated ?? ctx.suggestions_created) as
      number | undefined;
    if (count != null && count > 0) {
      return {
        count,
        i18nKey: 'activity.createdSuggestions',
        path: '/suggestions',
      };
    }
  }

  if (
    activity.workflowType === 'bulk_import' ||
    activity.workflowType === 'data_source_scan'
  ) {
    const count = (ctx.contactsCreated ?? ctx.contacts_created) as
      number | undefined;
    if (count != null && count > 0) {
      return { count, i18nKey: 'activity.createdContacts', path: '/contacts' };
    }
  }

  return null;
}

function formatTime(isoString: string | null): string {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

// ── Status icon ─────────────────────────────────────────────────────────────

const StatusIcon: React.FC<{ status: ActivityItem['status'] }> = ({
  status,
}) => {
  switch (status) {
    case 'running':
    case 'pending':
      return (
        <Loader2
          size={14}
          className="animate-spin text-info-600 shrink-0"
          aria-hidden="true"
        />
      );
    case 'completed':
      return (
        <CheckCircle2
          size={14}
          className="text-success-600 shrink-0"
          aria-hidden="true"
        />
      );
    case 'failed':
      return (
        <XCircle
          size={14}
          className="text-error-500 shrink-0"
          aria-hidden="true"
        />
      );
    case 'cancelled':
      return (
        <MinusCircle
          size={14}
          className="text-muted-foreground shrink-0"
          aria-hidden="true"
        />
      );
  }
};

// ── Running state details ───────────────────────────────────────────────────

const RunningDetails: React.FC<{
  activity: ActivityItem;
  onCancel: (id: string) => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}> = ({ activity, onCancel, t }) => (
  <>
    <span className="text-xs text-muted-foreground">
      {activity.itemsTotal > 0 && (
        <span>
          {t('activity.itemsProgress', {
            processed: activity.itemsProcessed,
            // The total is an early estimate for some jobs (Gmail discovery
            // counts as it pages): never show "500/201".
            total: Math.max(activity.itemsTotal, activity.itemsProcessed),
          })}
        </span>
      )}
      {activity.estimatedRemainingSeconds != null &&
        activity.estimatedRemainingSeconds > 0 && (
          <>
            {activity.itemsTotal > 0 && <span className="mx-1">&middot;</span>}
            <span>
              {t('activity.timeRemaining', {
                minutes: Math.ceil(activity.estimatedRemainingSeconds / 60),
              })}
            </span>
          </>
        )}
    </span>
    <button
      onClick={(e) => {
        e.stopPropagation();
        onCancel(activity.id);
      }}
      className="text-xs text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded px-1"
      aria-label={`${t('activity.cancel')} ${activity.title}`}
    >
      {t('activity.cancel')}
    </button>
  </>
);

// ── Completed state details ─────────────────────────────────────────────────

const CompletedDetails: React.FC<{
  activity: ActivityItem;
  onNavigate?: (path: string) => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}> = ({ activity, onNavigate, t }) => {
  const artifact = getArtifactLink(activity);

  return (
    <div className="flex items-center justify-between w-full">
      {artifact ? (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onNavigate?.(artifact.path);
          }}
          className="text-xs text-info-600 hover:text-info-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded"
          aria-label={`${t('activity.view')} ${activity.title}`}
        >
          {t(artifact.i18nKey, { count: artifact.count })} &rarr;{' '}
          {t('activity.view')}
        </button>
      ) : (
        <span className="text-xs text-muted-foreground">
          {t('activity.completed')}
        </span>
      )}
    </div>
  );
};

// ── Status details row ──────────────────────────────────────────────────────

const StatusDetails: React.FC<{
  activity: ActivityItem;
  consent: ActivityConsentState | null;
  onCancel: (id: string) => void;
  onRetry?: (id: string) => void;
  onDismiss?: (id: string) => void;
  onNavigate?: (path: string) => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}> = ({ activity, consent, onCancel, onRetry, onDismiss, onNavigate, t }) => {
  const isRunning =
    activity.status === 'running' || activity.status === 'pending';
  if (isRunning)
    return <RunningDetails activity={activity} onCancel={onCancel} t={t} />;
  if (activity.status === 'completed')
    return (
      <CompletedDetails activity={activity} onNavigate={onNavigate} t={t} />
    );
  if (activity.status === 'failed') {
    return (
      <ActivityFailedDetails
        activity={activity}
        consent={consent}
        onCancel={onCancel}
        onRetry={onRetry}
        onDismiss={onDismiss}
        t={t}
      />
    );
  }
  if (activity.status === 'cancelled') {
    return (
      <div className="flex items-center justify-between w-full">
        <span className="text-xs text-muted-foreground">
          {t('activity.cancelled')}
        </span>
        {onDismiss && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(activity.id);
            }}
            className="text-xs text-muted-foreground hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded px-1 ml-2 shrink-0"
            aria-label={`${t('activity.dismiss')} ${activity.title}`}
          >
            {t('activity.dismiss')}
          </button>
        )}
      </div>
    );
  }
  return null;
};

// ── Main card ───────────────────────────────────────────────────────────────

export interface ActivityCardProps {
  activity: ActivityItem;
  onCancel: (id: string) => void;
  onRetry?: (id: string) => void;
  onDismiss?: (id: string) => void;
  onNavigate?: (path: string) => void;
  stageTimestamps?: StageTimestamp[];
}

/**
 * DW-321 — a consent-stopped card manages consent in place. A Gmail-sourced
 * one reads the `gmail` consent record (Retry only while granted); any other
 * keeps Retry hidden. Only consent-stopped cards read consent at all.
 */
export const ActivityCard: React.FC<ActivityCardProps> = (props) => {
  const { t } = useTranslation();
  const { isHidden } = useHiddenSources();
  const { activity } = props;
  const message =
    activity.status === 'failed' ? activityConsentMessage(activity, t) : null;
  if (message === null) return <ActivityCardView {...props} consent={null} />;
  // Story 89.2 (AD-31): no Gmail consent row while Gmail is hidden.
  if (isGmailSourcedWorkflow(activity.workflowType) && !isHidden('gmail')) {
    return <GmailConsentActivityCard {...props} message={message} />;
  }
  return (
    <ActivityCardView {...props} consent={{ message, retryBlocked: true }} />
  );
};

const GmailConsentActivityCard: React.FC<
  ActivityCardProps & { message: string }
> = ({ message, ...props }) => {
  const { retryBlocked, refresh } = useGmailConsentRetry();
  return (
    <ActivityCardView
      {...props}
      consent={{ message, retryBlocked, onConsentChange: refresh }}
    />
  );
};

const ActivityCardView: React.FC<
  ActivityCardProps & { consent: ActivityConsentState | null }
> = ({
  activity,
  consent,
  onCancel,
  onRetry,
  onDismiss,
  onNavigate,
  stageTimestamps = [],
}) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);

  const isRunning =
    activity.status === 'running' || activity.status === 'pending';
  const showTime =
    (activity.status === 'completed' || activity.status === 'failed') &&
    activity.completedAt;

  return (
    <li
      className={cn(
        'rounded-md border bg-card px-3 py-2 text-sm',
        activity.notificationTier === 'persistent' ||
          activity.status === 'failed'
          ? 'border-error-500/50'
          : 'border-border'
      )}
    >
      <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
        {/* Row 1: Icon + Title + Chevron + Time */}
        <CollapsibleTrigger asChild>
          <button
            className="flex items-center gap-2 w-full text-left"
            aria-label={`${activity.title} — ${isExpanded ? t('activity.collapse') : t('activity.expand')}`}
          >
            <StatusIcon status={activity.status} />
            <span className="font-medium truncate flex-1">
              {activity.title}
            </span>
            {showTime && (
              <span className="text-xs text-muted-foreground shrink-0">
                {formatTime(activity.completedAt)}
              </span>
            )}
            <ChevronRight
              size={14}
              className={cn(
                'shrink-0 text-muted-foreground transition-transform duration-200',
                isExpanded && 'rotate-90'
              )}
              aria-hidden="true"
            />
          </button>
        </CollapsibleTrigger>

        {/* Row 2: Stage indicators (running only, collapsed view) */}
        {isRunning && !isExpanded && activity.totalStages > 0 && (
          <div className="mt-1">
            <StageIndicators
              workflowType={activity.workflowType}
              completedStages={activity.completedStages}
              totalStages={activity.totalStages}
              currentStage={activity.currentStage}
            />
          </div>
        )}

        {/* Row 3: Status-specific details (always visible) */}
        <div className="flex items-center justify-between mt-1">
          <StatusDetails
            activity={activity}
            consent={consent}
            onCancel={onCancel}
            onRetry={onRetry}
            onDismiss={onDismiss}
            onNavigate={onNavigate}
            t={t}
          />
        </div>

        {/* Expanded detail section */}
        <CollapsibleContent>
          {consent && (
            <ActivityConsentActions
              message={consent.message}
              showMessage={!activityStepFailureText(activity, t)}
              onConsentChange={consent.onConsentChange}
            />
          )}
          <ActivityDetailPanel
            activity={activity}
            stageTimestamps={stageTimestamps}
          />
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
};
