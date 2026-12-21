// SPDX-License-Identifier: EUPL-1.2
/**
 * Outlook slice of `useIntegrationStatus` (Story 54.1).
 *
 * Owns the Outlook status state. The loopback OAuth flow completes in the
 * main process, so clicking Connect only opens the browser; the app-root
 * `useOutlookOAuthCompleted` bridge publishes the completion to
 * `outlookOAuthCompletionStore`, and this slice reloads on it — the card flips
 * to "connected as …" without a manual refresh. (The toast and the consent
 * confirmation are the bridge's, so they fire once whatever is mounted.)
 *
 * DW-252: an OAuth completion first awaits `refreshConsentSnapshot` (when
 * given), so the card is re-stamped from a fresh consent read.
 *
 * Story 54.2: it also reloads when a "Sync now" completes
 * (`outlookSyncCompletionStore`), so the card's last-sync time is current.
 *
 * Split out so `useIntegrationStatus` stays within its component-size
 * baseline.
 */
import { useCallback, useEffect, useState } from 'react';
import type { IntegrationStatus } from '../../components/settings/types';
import { fetchOutlookStatus } from './integrationStatusChannels';
import { subscribeToOutlookOAuthCompletion } from './outlookOAuthCompletionStore';
import { subscribeToOutlookSyncCompletion } from './outlookSyncCompletionStore';

export interface UseOutlookIntegrationStatusReturn {
  outlookStatus: IntegrationStatus | null;
  loadOutlookStatus: () => Promise<void>;
  clearOutlookStatus: () => void;
}

export function useOutlookIntegrationStatus(
  refreshConsentSnapshot?: () => Promise<void>
): UseOutlookIntegrationStatusReturn {
  const [outlookStatus, setOutlookStatus] = useState<IntegrationStatus | null>(
    null
  );

  const loadOutlookStatus = useCallback(async () => {
    const status = await fetchOutlookStatus();
    if (status) setOutlookStatus(status);
  }, []);

  // Disconnecting never unconfigures the build: keep `configured` so the
  // card stays visible after a disconnect.
  const clearOutlookStatus = useCallback(() => {
    setOutlookStatus((current) => ({
      connected: false,
      configured: current?.configured,
    }));
  }, []);

  useEffect(
    () =>
      subscribeToOutlookOAuthCompletion(() => {
        void (async () => {
          await refreshConsentSnapshot?.();
          await loadOutlookStatus();
        })();
      }),
    [loadOutlookStatus, refreshConsentSnapshot]
  );

  useEffect(
    () =>
      subscribeToOutlookSyncCompletion(() => {
        void loadOutlookStatus();
      }),
    [loadOutlookStatus]
  );

  return { outlookStatus, loadOutlookStatus, clearOutlookStatus };
}
