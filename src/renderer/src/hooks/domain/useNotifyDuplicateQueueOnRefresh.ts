// SPDX-License-Identifier: EUPL-1.2
/**
 * Notifies the duplicate-queue signal whenever a page's post-resolution
 * refresh counter moves (DW-344). The first value is the mount, not a
 * resolution, so it does not notify.
 */
import { useEffect, useRef } from 'react';
import { notifyDuplicateQueueChanged } from './duplicateQueueSignal';

export function useNotifyDuplicateQueueOnRefresh(refreshKey: number): void {
  const firstRef = useRef(refreshKey);
  useEffect(() => {
    if (refreshKey !== firstRef.current) notifyDuplicateQueueChanged();
  }, [refreshKey]);
}
