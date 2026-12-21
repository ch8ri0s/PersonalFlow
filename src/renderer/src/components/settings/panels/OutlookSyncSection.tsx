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
 *
 * Story 54.5: an auto-sync switch (`role="switch"`, default on) controls the
 * background interval and app-focus syncs; a background run shows the same
 * busy state and reloads the health readout when it finishes.
 */
import React, { useMemo } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button, Separator } from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { OutlookSyncSkipReason } from '../../../ipc/operations/outlookOperations';
import { useOutlookSync, type OutlookSyncNotice } from './hooks/useOutlookSync';
import { useOutlookAutoSync } from './hooks/useOutlookAutoSync';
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

interface OutlookAutoSyncSwitchProps {
  enabled: boolean;
  saving: boolean;
  onToggle: () => void;
  tSettings: Translate;
}

/** The auto-sync switch; its state is spelled out by `aria-checked`. */
const OutlookAutoSyncSwitch: React.FC<OutlookAutoSyncSwitchProps> = ({
  enabled,
  saving,
  onToggle,
  tSettings,
}) => (
  <div className="flex items-center justify-between gap-2 pt-1">
    <div>
      <p
        id="outlook-auto-sync-label"
        className="text-sm font-medium text-foreground"
      >
        {tSettings('integrationServices.outlook.autoSyncLabel')}
      </p>
      <p
        id="outlook-auto-sync-description"
        className="text-xs text-muted-foreground"
      >
        {tSettings('integrationServices.outlook.autoSyncDescription')}
      </p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-labelledby="outlook-auto-sync-label"
      aria-describedby="outlook-auto-sync-description"
      aria-disabled={saving}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors aria-disabled:opacity-50 ${
        enabled ? 'bg-success-600' : 'bg-muted'
      }`}
      data-testid="outlook-auto-sync-toggle"
    >
      <span
        aria-hidden="true"
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          enabled ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const OutlookSyncSection: React.FC = () => {
  const { tSettings } = useTranslation();
  const { busy, notice, healthRefreshKey, syncNow } = useOutlookSync();
  const autoSync = useOutlookAutoSync();
  const isProblem = notice !== null && notice.kind !== 'completed';
  const healthKey = useMemo(
    () => ({ notice, healthRefreshKey }),
    [notice, healthRefreshKey]
  );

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
        <OutlookAutoSyncSwitch
          enabled={autoSync.enabled}
          saving={autoSync.saving}
          onToggle={() => {
            if (!autoSync.saving) void autoSync.toggle();
          }}
          tSettings={tSettings}
        />
        <OutlookSyncHealthBlock refreshKey={healthKey} />
      </section>
    </>
  );
};
