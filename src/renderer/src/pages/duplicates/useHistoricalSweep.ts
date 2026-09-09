// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.7 / PERF-02 — user-invoked historical dedup sweep with cancel.
 *
 * The sweep is idempotent and checks its AbortSignal at batch boundaries, so
 * a cancelled run still reports (and keeps) the auto-merges it performed;
 * the next run simply resumes. This hook owns that lifecycle so the page
 * stays a thin layout shell.
 */

import { useCallback, useState } from 'react';
import { duplicateDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type { useMergeNotifications } from '../../components/DuplicateManagement/useMergeNotifications';
import type { useTranslation } from '../../hooks';

type Notifications = Pick<
  ReturnType<typeof useMergeNotifications>,
  | 'showMergeLoading'
  | 'showMergeInfo'
  | 'showMergeWarning'
  | 'dismissNotification'
>;

interface UseHistoricalSweepOptions {
  notifications: Notifications;
  tDuplicates: ReturnType<typeof useTranslation>['tDuplicates'];
  /** Called after any run that may have changed persisted state. */
  onSwept: () => void;
}

export interface UseHistoricalSweepReturn {
  isSweeping: boolean;
  runSweep: () => Promise<void>;
  cancelSweep: () => Promise<void>;
}

export function useHistoricalSweep({
  notifications,
  tDuplicates,
  onSwept,
}: UseHistoricalSweepOptions): UseHistoricalSweepReturn {
  const [isSweeping, setIsSweeping] = useState(false);

  const runSweep = useCallback(async () => {
    setIsSweeping(true);
    const loadingId = notifications.showMergeLoading(
      tDuplicates('historicalSweep.running')
    );
    try {
      const result = await duplicateDirectClient.runHistoricalSweep();
      notifications.dismissNotification(loadingId as string);
      if (result.success && result.data) {
        const { cancelled, autoMerged, queued, scanned } = result.data;
        notifications.showMergeInfo(
          tDuplicates(
            cancelled ? 'historicalSweep.cancelled' : 'historicalSweep.complete'
          ),
          tDuplicates('historicalSweep.summary', {
            autoMerged,
            queued,
            scanned,
          })
        );
        onSwept();
      } else {
        notifications.showMergeWarning(tDuplicates('historicalSweep.failed'));
      }
    } catch (err) {
      notifications.dismissNotification(loadingId as string);
      logger.error('Historical sweep failed:', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      notifications.showMergeWarning(tDuplicates('historicalSweep.failed'));
    } finally {
      setIsSweeping(false);
    }
  }, [notifications, tDuplicates, onSwept]);

  const cancelSweep = useCallback(async () => {
    try {
      await duplicateDirectClient.cancelScan();
    } catch (err) {
      // A failed cancel leaves the sweep running, which the busy button
      // already communicates — no second warning needed.
      logger.warn('Failed to cancel historical sweep:', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  return { isSweeping, runSweep, cancelSweep };
}
