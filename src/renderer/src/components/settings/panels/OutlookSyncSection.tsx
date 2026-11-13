// SPDX-License-Identifier: EUPL-1.2
/**
 * OutlookSyncSection — "Sync now" for a connected Outlook account
 * (Story 54.2), shown in the integration detail dialog.
 *
 * Shows a busy state while a run is in flight and the outcome — including
 * why a sync was skipped (not connected, consent, expired sign-in). The
 * last successful sync is the dialog's generic "Last synced" row. The
 * outcome is a polite live region, and every state is spelled out in text,
 * never conveyed by color alone. While busy the button stays focusable
 * (`aria-disabled`, not `disabled`, which would drop keyboard focus) and a
 * click on it does nothing. Below it, the read-only sync-health readout
 * (Story 54.3) reloads after every run.
 */
import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Separator } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { OutlookSyncSkipReason } from '../../../ipc/operations/outlookOperations';
import { useOutlookSync, type OutlookSyncNotice } from './hooks/useOutlookSync';
import { OutlookSyncHealthBlock } from './OutlookSyncHealthBlock';

type Translate = (key: string, params?: Record<string, unknown>) => string;

const SKIP_KEYS = new Map<OutlookSyncSkipReason, string>([
  ['not_connected', 'integrations.outlook.sync.skippedNotConnected'],
  ['consent', 'integrations.outlook.sync.skippedConsent'],
  ['reauth', 'integrations.outlook.sync.skippedReauth'],
]);

function noticeText(notice: OutlookSyncNotice, tSettings: Translate): string {
  switch (notice.kind) {
    case 'completed':
      return notice.applied > 0
        ? tSettings('integrations.outlook.sync.completed', {
            count: notice.applied,
          })
        : tSettings('integrations.outlook.sync.upToDate');
    case 'partial':
      // Quarantined items are never retried: do not promise a retry.
      return notice.setAside > 0
        ? tSettings('integrations.outlook.sync.partialSetAside', {
            count: notice.failed,
            setAside: notice.setAside,
          })
        : tSettings('integrations.outlook.sync.partial', {
            count: notice.failed,
          });
    case 'aborted':
      return tSettings('integrations.outlook.sync.aborted');
    case 'emptyListing':
      return tSettings('integrations.outlook.sync.emptyListing');
    case 'skipped':
      return tSettings(
        SKIP_KEYS.get(notice.reason) ??
          'integrations.outlook.sync.skippedNotConnected'
      );
    case 'failed':
    default:
      return tSettings('integrations.outlook.sync.failed');
  }
}

export const OutlookSyncSection: React.FC = () => {
  const { tSettings } = useTranslation();
  const { busy, notice, syncNow } = useOutlookSync();
  const isProblem = notice !== null && notice.kind !== 'completed';

  return (
    <>
      <Separator />
      <section
        aria-labelledby="outlook-sync-title"
        className="space-y-2"
        data-testid="outlook-sync-section"
      >
        <h4
          id="outlook-sync-title"
          className="text-sm font-medium text-foreground"
        >
          {tSettings('integrations.outlook.sync.title')}
        </h4>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {tSettings('integrations.outlook.sync.description')}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 aria-disabled:opacity-50"
            onClick={() => {
              if (!busy) void syncNow();
            }}
            aria-disabled={busy}
            aria-busy={busy}
            data-testid="outlook-sync-now-button"
          >
            <RefreshCw
              className={
                busy ? 'h-4 w-4 mr-1.5 animate-spin' : 'h-4 w-4 mr-1.5'
              }
              aria-hidden="true"
            />
            {busy
              ? tSettings('integrations.outlook.sync.syncing')
              : tSettings('integrations.outlook.sync.syncNow')}
          </Button>
        </div>
        <p
          role="status"
          aria-live="polite"
          className={
            isProblem ? 'text-sm text-destructive' : 'text-sm text-foreground'
          }
          data-testid="outlook-sync-notice"
        >
          {notice ? noticeText(notice, tSettings) : ''}
        </p>
        <OutlookSyncHealthBlock refreshKey={notice} />
      </section>
    </>
  );
};
