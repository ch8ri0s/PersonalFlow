// SPDX-License-Identifier: EUPL-1.2
/**
 * State + actions for the Outlook "Sync now" section (Story 54.2).
 *
 * The main process runs one sync at a time per account and hands a second
 * request the same run, so re-opening the panel mid-sync simply joins it.
 * A completed run — or a `reauth` skip, which flips the integration to
 * `error` — is published to `outlookSyncCompletionStore`, which makes the
 * Outlook card reload: its last-sync time is current, and it stops claiming
 * "connected" once the Microsoft sign-in has expired. That reload unmounts
 * the sync section (it only shows for a connected account), so the
 * expired-sign-in explanation is also raised as a toast, which outlives it.
 * Both happen even when the section was closed mid-run.
 *
 * Story 54.5: a background (interval / app-focus) run shows as busy too, and
 * its `finished` progress event bumps `healthRefreshKey` so the health
 * readout reloads. The card reload itself is the app-root
 * `useOutlookSyncProgress`, which runs whether or not this section is open.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { outlookClient } from '../../../../ipc/clients';
import type { ServiceResult } from '../../../../ipc/createIPCClient';
import {
  OUTLOOK_EMPTY_LISTING_CODE,
  type OutlookSyncOutcome,
  type OutlookSyncSkipReason,
} from '../../../../ipc/operations/outlookOperations';
import { publishOutlookSyncCompletion } from '../../../../hooks/app/outlookSyncCompletionStore';
import { useToast } from '../../../../hooks/app/useToast';
import { subscribeToOutlookSyncProgress } from '../../../../hooks/app/useOutlookSyncProgress';

/** The expired-sign-in explanation (same text as the section's notice). */
export const OUTLOOK_SYNC_REAUTH_KEY =
  'settings.integrations.outlook.sync.skippedReauth';

/** What the section tells the user after a run. */
export type OutlookSyncNotice =
  | { kind: 'completed'; applied: number }
  /** `setAside` of the `failed` items were quarantined: no retry for them. */
  | { kind: 'partial'; failed: number; setAside: number }
  | { kind: 'aborted' }
  /** Outlook listed no contacts at all: the run was blocked, nothing changed. */
  | { kind: 'emptyListing' }
  | { kind: 'skipped'; reason: OutlookSyncSkipReason }
  | { kind: 'failed' };

export function toOutlookSyncNotice(
  result: ServiceResult<OutlookSyncOutcome>
): OutlookSyncNotice {
  const outcome = result.data;
  if (!result.success && result.code === OUTLOOK_EMPTY_LISTING_CODE) {
    return { kind: 'emptyListing' };
  }
  if (!result.success || !outcome) return { kind: 'failed' };
  if (outcome.status === 'skipped') {
    return { kind: 'skipped', reason: outcome.reason };
  }
  if (outcome.aborted) return { kind: 'aborted' };
  if (outcome.failed > 0) {
    return {
      kind: 'partial',
      failed: outcome.failed,
      setAside: outcome.quarantinedNew ?? 0,
    };
  }
  return { kind: 'completed', applied: outcome.applied };
}

/** True when the outcome changed what the Outlook card should show. */
export function refreshesOutlookStatus(outcome: OutlookSyncOutcome): boolean {
  return outcome.status === 'completed' || outcome.reason === 'reauth';
}

function isReauthSkip(outcome: OutlookSyncOutcome | undefined): boolean {
  return outcome?.status === 'skipped' && outcome.reason === 'reauth';
}

export interface UseOutlookSyncReturn {
  busy: boolean;
  notice: OutlookSyncNotice | null;
  /** Changes after every finished background run. */
  healthRefreshKey: number;
  syncNow: () => Promise<void>;
}

export function useOutlookSync(): UseOutlookSyncReturn {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<OutlookSyncNotice | null>(null);
  const [backgroundBusy, setBackgroundBusy] = useState(false);
  const [healthRefreshKey, setHealthRefreshKey] = useState(0);
  const mounted = useRef(true);
  const toast = useToast();
  const { t } = useTranslation();

  const syncNow = useCallback(async () => {
    setBusy(true);
    setNotice(null);
    const result = await outlookClient.sync();
    const outcome = result.success ? result.data : undefined;
    // The card reload below unmounts this section on a reauth skip.
    if (isReauthSkip(outcome)) toast.error(t(OUTLOOK_SYNC_REAUTH_KEY));
    if (outcome && refreshesOutlookStatus(outcome)) {
      publishOutlookSyncCompletion();
    }
    if (!mounted.current) return;
    setBusy(false);
    setNotice(toOutlookSyncNotice(result));
  }, [toast, t]);

  useEffect(() => {
    mounted.current = true;
    void outlookClient.getSyncStatus().then((result) => {
      if (!mounted.current || !result.success || !result.data) return;
      // A run is already in flight (e.g. the panel was reopened): join it.
      if (result.data.inProgress) void syncNow();
    });
    return () => {
      mounted.current = false;
    };
  }, [syncNow]);

  useEffect(
    () =>
      subscribeToOutlookSyncProgress((progress) => {
        if (progress.phase === 'started') {
          setBackgroundBusy(true);
          return;
        }
        setBackgroundBusy(false);
        setHealthRefreshKey((key) => key + 1);
      }),
    []
  );

  return {
    busy: busy || backgroundBusy,
    notice,
    healthRefreshKey,
    syncNow,
  };
}
