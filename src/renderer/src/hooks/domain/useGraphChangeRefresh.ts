// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphChangeRefresh — keeps a graph seed current with `kg:change`
 * (Story 86.5; AR8 / AD-108).
 *
 * While `enabled`, subscribes through the renderer's existing change path,
 * `dataService.subscribe`, for every entity type a graph seed can hold. The
 * subscription manager already coalesces a burst into one `Change[]` batch
 * per type (150 ms trailing); each delivered batch restarts a further 500 ms
 * trailing timer here, so an import that spans several batches and several
 * types still refreshes once. A steady stream (a sync every few hundred ms)
 * would restart that timer for ever, so a refresh also runs at the latest
 * 5 s after the first change it covers. Disabling or unmounting removes every
 * subscription and drops a pending refresh.
 *
 * A refresh never supersedes a load: the seed hooks keep only the latest
 * fetch, so a refresh landing on a mode switch would discard the new mode's
 * result — and, if the refresh then failed, strand the old mode's seed on
 * screen. The caller reports each load through the returned `trackLoad`; a
 * refresh that comes due while one is in flight runs once it lands.
 *
 * Relation writes announce both endpoint entities (AD-28, Story 80.2), so a
 * relation-only edit refreshes through its endpoints' entity types.
 */

import { useCallback, useEffect, useRef } from 'react';
import { dataService } from '../../services/UnifiedDataService';
import type { SubscribableEntityType } from '../../services/UnifiedDataService';

/**
 * The `kg:change` entity types whose entities can appear in a graph seed —
 * `tag` included: tag creates broadcast it, and Tag mode draws tag hubs.
 */
export const GRAPH_CHANGE_ENTITY_TYPES: readonly SubscribableEntityType[] = [
  'contact',
  'company',
  'entity',
  'tag',
];

/** Trailing debounce on top of the subscription manager's own 150 ms. */
export const GRAPH_REFRESH_DEBOUNCE_MS = 500;

/** Longest a refresh waits after the first change it covers. */
export const GRAPH_REFRESH_MAX_WAIT_MS = 5000;

/** Report a load (a first fetch, a mode switch, an explicit refetch). */
export type TrackLoad = (load: Promise<unknown>) => void;

export function useGraphChangeRefresh(
  enabled: boolean,
  refresh: () => void
): TrackLoad {
  // The latest refresh, read when it runs — a mode switch re-creates it, and
  // that must not tear the subscriptions down and set them up again.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  /** `loadSeq` identifies the latest load; `queued` is a refresh waiting on it. */
  const gateRef = useRef({ loadSeq: 0, loading: false, queued: false });

  useEffect(() => {
    if (!enabled) return undefined;

    const gate = gateRef.current;
    let timer: ReturnType<typeof setTimeout> | null = null;
    /** When the first change the pending refresh covers arrived. */
    let firstChangeAt = 0;
    const scheduleRefresh = () => {
      const now = Date.now();
      if (timer === null) firstChangeAt = now;
      else clearTimeout(timer);
      const deadline = firstChangeAt + GRAPH_REFRESH_MAX_WAIT_MS;
      const delay = Math.min(GRAPH_REFRESH_DEBOUNCE_MS, deadline - now);
      timer = setTimeout(
        () => {
          timer = null;
          if (gate.loading) gate.queued = true;
          else refreshRef.current();
        },
        Math.max(0, delay)
      );
    };

    const unsubscribes = GRAPH_CHANGE_ENTITY_TYPES.map((entityType) =>
      dataService.subscribe(entityType, scheduleRefresh)
    );

    return () => {
      gate.queued = false;
      if (timer !== null) clearTimeout(timer);
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [enabled]);

  return useCallback((load: Promise<unknown>) => {
    const gate = gateRef.current;
    const loadId = ++gate.loadSeq;
    gate.loading = true;
    const settle = () => {
      // Only the latest load releases the gate; an older one was superseded.
      if (loadId !== gate.loadSeq) return;
      gate.loading = false;
      if (!gate.queued) return;
      gate.queued = false;
      refreshRef.current();
    };
    load.then(settle, settle);
  }, []);
}
