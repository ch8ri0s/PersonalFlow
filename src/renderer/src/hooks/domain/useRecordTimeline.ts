// SPDX-License-Identifier: EUPL-1.2
/**
 * useRecordTimeline — data hook for the Activity tab (Story 11-3).
 *
 * Fetches the first page of `kg:timeline:get` for the selected kinds, appends
 * further pages on `loadMore`, and refetches from the top when a `kg:change`
 * names this record. A sequence number discards responses that a newer
 * request (kind toggle, record switch, change refetch) has superseded; it
 * never blocks the newer request (AD-16).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { timelineClient } from '../../ipc/clients';
import type {
  TimelineEvent,
  TimelineKind,
} from '../../ipc/operations/timelineOperations';
import { dataService } from '../../services/UnifiedDataService';
import { changeTouches } from '../../services/unifiedData/changeTouches';

export const TIMELINE_PAGE_SIZE = 25;

type Status = 'idle' | 'loading' | 'ready' | 'error';

interface TimelineState {
  events: TimelineEvent[];
  nextCursor: string | null;
  status: Status;
  isLoadingMore: boolean;
}

const INITIAL: TimelineState = {
  events: [],
  nextCursor: null,
  status: 'idle',
  isLoadingMore: false,
};

export interface UseRecordTimelineReturn extends TimelineState {
  loadMore: () => void;
}

export function useRecordTimeline(options: {
  entityId: string;
  kinds: readonly TimelineKind[];
  enabled: boolean;
}): UseRecordTimelineReturn {
  const { entityId, kinds, enabled } = options;
  const [state, setState] = useState<TimelineState>(INITIAL);
  const seqRef = useRef(0);
  const kindsKey = kinds.join(',');

  const fetchPage = useCallback(
    async (cursor: string | null) => {
      const seq = ++seqRef.current;
      const selected = kindsKey ? (kindsKey.split(',') as TimelineKind[]) : [];
      if (selected.length === 0) {
        setState({ ...INITIAL, status: 'ready' });
        return;
      }
      setState((prev) =>
        cursor
          ? { ...prev, isLoadingMore: true }
          : { ...INITIAL, status: 'loading' }
      );
      let result: Awaited<ReturnType<typeof timelineClient.get>>;
      try {
        result = await timelineClient.get({
          entityId,
          kinds: selected,
          limit: TIMELINE_PAGE_SIZE,
          ...(cursor ? { beforeCursor: cursor } : {}),
        });
      } catch {
        result = { success: false };
      }
      if (seq !== seqRef.current) return;
      const page = result.success ? result.data : undefined;
      if (!page) {
        setState((prev) => ({
          ...prev,
          status: 'error',
          isLoadingMore: false,
        }));
        return;
      }
      setState((prev) => ({
        events: cursor ? [...prev.events, ...page.events] : page.events,
        nextCursor: page.nextCursor,
        status: 'ready',
        isLoadingMore: false,
      }));
    },
    [entityId, kindsKey]
  );

  useEffect(() => {
    if (!enabled) return;
    void fetchPage(null);
  }, [enabled, fetchPage]);

  useEffect(() => {
    if (!enabled) return undefined;
    return dataService.subscribe('contact', (changes) => {
      if (changes.some((change) => changeTouches(change, entityId))) {
        void fetchPage(null);
      }
    });
  }, [enabled, entityId, fetchPage]);

  const nextCursor = state.nextCursor;
  const loadMore = useCallback(() => {
    if (nextCursor) void fetchPage(nextCursor);
  }, [fetchPage, nextCursor]);

  return { ...state, loadMore };
}
