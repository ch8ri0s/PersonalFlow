// SPDX-License-Identifier: EUPL-1.2
/**
 * GapDispositionNotice — Story 49.4. Under the Profile Gaps heading: the Undo
 * affordance for the last dismiss or snooze, or the error of a failed write.
 * The change itself is announced by the panel's live region, so the undo bar
 * is not a live region; the error is an alert. A failed undo keeps the bar, so
 * the user can retry.
 */
import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Alert, AlertDescription, Button } from '../../ui';
import { useTranslation } from 'react-i18next';
import type { GapDispositionOutcome } from './hooks/useGapDispositions';

interface GapDispositionNoticeProps {
  lastAction: GapDispositionOutcome | null;
  failure: GapDispositionOutcome | null;
  busy: boolean;
  onUndo: () => void;
  onClose: () => void;
}

export const GapDispositionNotice: React.FC<GapDispositionNoticeProps> = ({
  lastAction,
  failure,
  busy,
  onUndo,
  onClose,
}) => {
  const { t } = useTranslation();

  const error = failure && (
    <Alert className="mb-2" data-testid="profile-gaps-disposition-error">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertDescription>
        {t(`gaps.disposition.error.${failure.action}`, {
          gap: t(`gaps.${failure.gapType}.label`),
        })}
      </AlertDescription>
    </Alert>
  );
  if (!lastAction) return error || null;

  const gap = t(`gaps.${lastAction.gapType}.label`);
  const message =
    lastAction.action === 'snooze'
      ? t('gaps.disposition.snoozedNotice', {
          gap,
          count: lastAction.snoozeDays,
        })
      : t('gaps.disposition.dismissedNotice', { gap });

  return (
    <>
      {error}
      <div
        className="mb-2 flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
        data-testid="profile-gaps-undo-notice"
      >
        <span>{message}</span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onUndo}
            data-testid="profile-gaps-undo"
          >
            {t('gaps.disposition.undo')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onClose}
            aria-label={t('gaps.disposition.closeNotice')}
            data-testid="profile-gaps-undo-close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </>
  );
};
