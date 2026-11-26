// SPDX-License-Identifier: EUPL-1.2
/**
 * Refreshes a Duplicates view when main announces newly queued review groups
 * (DW-338): a `Contact` change whose entity id is a `-dedup-check`
 * announcement. Ordinary contact edits are ignored, so a queue under review
 * does not reshuffle. One refresh per burst, after a short quiet period;
 * unmounting drops the subscription and any pending refresh.
 */
import { useEffect, useRef } from 'react';
import { dataService } from '../../services/UnifiedDataService';
import { changedIds } from '../../services/unifiedData/changeTouches';
import { isDuplicateQueueChangeId } from '../../../../shared/duplicateQueueChange';

/** Quiet period before refreshing, so a burst of announcements reloads once. */
export const DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS = 300;

export function useDuplicateQueueChangeRefresh(refresh: () => void): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = dataService.subscribe('contact', (changes) => {
      const queued = changes.some((change) =>
        changedIds(change).some(isDuplicateQueueChangeId)
      );
      if (!queued) return;
      clearTimeout(timer);
      timer = setTimeout(
        () => refreshRef.current(),
        DUPLICATE_QUEUE_REFRESH_DEBOUNCE_MS
      );
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);
}
