// SPDX-License-Identifier: EUPL-1.2
/**
 * Keeps an open record page current with `kg:change`: when a sync, a merge or
 * another window writes the record, `refresh` runs — once per burst, since a
 * single save often broadcasts several changes.
 *
 * A deletion is not refreshed (the reload would only fail): the page keeps
 * what it shows and its own delete flow navigates away.
 */
import { useEffect, useRef } from 'react';
import { dataService } from '../../services/UnifiedDataService';
import { changeTouches } from '../../services/unifiedData/changeTouches';

/** Quiet period before refreshing, so a burst of changes reloads once. */
export const RECORD_REFRESH_DEBOUNCE_MS = 300;

export function useRecordChangeRefresh(
  kind: 'contact' | 'company',
  id: string | undefined,
  refresh: () => void
): void {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    if (!id) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = dataService.subscribe(kind, (changes) => {
      const touched = changes.some(
        (change) => change.operation !== 'deleted' && changeTouches(change, id)
      );
      if (!touched) return;
      clearTimeout(timer);
      timer = setTimeout(
        () => refreshRef.current(),
        RECORD_REFRESH_DEBOUNCE_MS
      );
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [kind, id]);
}
