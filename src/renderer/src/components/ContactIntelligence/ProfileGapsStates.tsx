// SPDX-License-Identifier: EUPL-1.2
/**
 * Non-list parts of the Profile Gaps panel — Story 49.3: the aria-live
 * region, the loading / error / complete states and the inline hint shown
 * when a refresh failed but the last list is still on screen. Story 49.4 adds
 * the all-hidden state and the hidden-gap count.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, CircleCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LoadingSpinner } from '../LoadingSpinner';
import { Alert, AlertDescription, Button } from '../../ui';
import type { GapType } from '../../ipc/operations/intelligenceOperations';
import type { ProfileGapsDelta } from './hooks/useProfileGaps';

/** Key for a gap that left the list: a disposition names itself (Story 49.4). */
function resolvedKey(cause: ProfileGapsDelta['cause']): string {
  if (cause === 'dismiss') return 'gaps.announce.dismissed';
  if (cause === 'snooze') return 'gaps.announce.snoozed';
  return 'gaps.announce.resolved';
}

/** Key for a gap that joined the list; an undo shows it again. */
function appearedKey(cause: ProfileGapsDelta['cause']): string {
  return cause === 'clear' ? 'gaps.announce.restored' : 'gaps.announce.appeared';
}

function useAnnouncement(delta: ProfileGapsDelta | null): string {
  const { t } = useTranslation();
  if (!delta) return '';
  const label = (gap: GapType) => t(`gaps.${gap}.label`);
  return [
    ...delta.resolved.map((gap) =>
      t(resolvedKey(delta.cause), { gap: label(gap) })
    ),
    ...delta.appeared.map((gap) =>
      t(appearedKey(delta.cause), { gap: label(gap) })
    ),
  ].join('. ');
}

/**
 * Text is set after the region mounts (a region inserted with content is often
 * not announced) and keyed on the delta sequence, so an identical consecutive
 * delta still produces a new text node. Only a new delta announces: a language
 * change re-renders the message but does not re-read an old delta.
 */
export const GapsLiveRegion: React.FC<{ delta: ProfileGapsDelta | null }> = ({
  delta,
}) => {
  const message = useAnnouncement(delta);
  const messageRef = useRef(message);
  messageRef.current = message;
  const [live, setLive] = useState({ key: 0, text: '' });
  useEffect(() => {
    if (delta) setLive({ key: delta.sequence, text: messageRef.current });
  }, [delta]);
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
      data-testid="profile-gaps-live"
    >
      <span key={live.key}>{live.text}</span>
    </div>
  );
};

/**
 * A Retry button that, when a successful retry unmounts it while it holds
 * focus, hands focus to `onFocusLost` (the panel heading) instead of letting it
 * drop to <body>. The layout cleanup runs before the node leaves the DOM.
 */
const RetryButton: React.FC<{
  onRetry: () => void;
  onFocusLost: () => void;
  variant: 'outline' | 'ghost';
  testId: string;
}> = ({ onRetry, onFocusLost, variant, testId }) => {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  const onFocusLostRef = useRef(onFocusLost);
  onFocusLostRef.current = onFocusLost;
  useLayoutEffect(() => {
    const button = ref.current;
    return () => {
      if (button && document.activeElement === button) onFocusLostRef.current();
    };
  }, []);
  return (
    <Button
      ref={ref}
      type="button"
      size="sm"
      variant={variant}
      onClick={onRetry}
      data-testid={testId}
    >
      {t('gaps.retry')}
    </Button>
  );
};

interface RetryProps {
  onRetry: () => void;
  onFocusLost: () => void;
}

export const GapsLoading: React.FC = () => {
  const { t } = useTranslation();
  return (
    <output
      className="flex items-center py-4"
      data-testid="profile-gaps-loading"
    >
      <LoadingSpinner size="sm" centered={false} />
      <span className="text-sm text-muted-foreground ml-2">
        {t('gaps.loading')}
      </span>
    </output>
  );
};

export const GapsError: React.FC<RetryProps> = ({ onRetry, onFocusLost }) => {
  const { t } = useTranslation();
  return (
    <Alert data-testid="profile-gaps-error">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription className="flex items-center justify-between gap-2">
        <span>{t('gaps.error')}</span>
        <RetryButton
          onRetry={onRetry}
          onFocusLost={onFocusLost}
          variant="outline"
          testId="profile-gaps-retry"
        />
      </AlertDescription>
    </Alert>
  );
};

/** A refresh failed; the last list stays and keeps focus. Non-blocking. */
export const GapsRefreshError: React.FC<RetryProps> = ({
  onRetry,
  onFocusLost,
}) => {
  const { t } = useTranslation();
  return (
    <output
      className="flex items-center justify-between gap-2 text-xs text-muted-foreground pb-2"
      data-testid="profile-gaps-refresh-error"
    >
      <span className="flex items-center gap-1">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        {t('gaps.refreshError')}
      </span>
      <RetryButton
        onRetry={onRetry}
        onFocusLost={onFocusLost}
        variant="ghost"
        testId="profile-gaps-refresh-retry"
      />
    </output>
  );
};

export const GapsComplete: React.FC = () => {
  const { t } = useTranslation();
  return (
    <p
      className="flex items-center gap-2 text-sm py-2"
      data-testid="profile-gaps-complete"
    >
      <CircleCheck
        className="h-4 w-4 text-[var(--color-success-600)]"
        aria-hidden="true"
      />
      {t('gaps.empty')}
    </p>
  );
};

/** Story 49.4: every gap is dismissed or snoozed — never "Profile is complete". */
export const GapsAllHidden: React.FC = () => {
  const { t } = useTranslation();
  return (
    <p className="text-sm py-2" data-testid="profile-gaps-all-hidden">
      {t('gaps.disposition.allHidden')}
    </p>
  );
};

/** Story 49.4: how many dispositions currently hide gaps. */
export const GapsHiddenCount: React.FC<{ count: number }> = ({ count }) => {
  const { t } = useTranslation();
  return (
    <p
      className="text-xs text-muted-foreground pt-2"
      data-testid="profile-gaps-hidden-count"
    >
      {t('gaps.disposition.hidden', { count })}
    </p>
  );
};
