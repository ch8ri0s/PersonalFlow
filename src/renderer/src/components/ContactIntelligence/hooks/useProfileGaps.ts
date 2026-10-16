// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGaps — Story 49.3.
 *
 * Loads a contact's gap signals through `intelligenceDirectClient` (the single
 * snake_case → camelCase point) and keeps them live:
 * - refetches on a `kg:change` for this contact, and whenever the host bumps
 *   `refreshKey` (relation and note writes do not broadcast for the contact, so
 *   panel-launched actions refetch explicitly);
 * - drops responses for a previous contact or an older request;
 * - reports only the gap types that appeared or resolved between two
 *   successful results, so the live region never re-reads the whole list.
 *
 * Story 49.4: it asks for dismissed and snoozed gaps too and keeps only the
 * open ones in `gaps`, so `hiddenCount` lets the panel tell "complete" from
 * "everything hidden". A disposition the user just recorded is passed to
 * `markDisposition` first, so the next delta names it (dismissed, snoozed,
 * restored) instead of "resolved". `orphan` groups the other gaps in the
 * panel, so a delta involving it is announced as one change.
 *
 * The list is rendered in received order: the service already sorts it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import { dataService, type Change } from '../../../services/UnifiedDataService';
import type {
  GapDispositionAction,
  GapSignalView,
  GapType,
} from '../../../ipc/operations/intelligenceOperations';

export type ProfileGapsStatus = 'loading' | 'error' | 'ready';

/** Gap types that changed between the previous and the latest successful result. */
export interface ProfileGapsDelta {
  appeared: GapType[];
  resolved: GapType[];
  /** Increments per delta so identical consecutive deltas still re-announce. */
  sequence: number;
  /** Set when the delta follows a disposition the user recorded here. */
  cause?: GapDispositionAction;
}

export interface UseProfileGapsResult {
  /** Open gaps only. */
  gaps: GapSignalView[];
  /** Gaps a dismissal or snooze currently hides. */
  hiddenCount: number;
  status: ProfileGapsStatus;
  error: string | null;
  refetch: () => void;
  /** Null until a successful refetch changes the gap set; the first load is silent. */
  announcement: ProfileGapsDelta | null;
  /** Names the disposition about to be written (null when it failed). */
  markDisposition: (action: GapDispositionAction | null) => void;
  /** Refetch after a successful disposition write. */
  settleDisposition: () => void;
}

/**
 * Host-held record of the last successful gap set for one contact. It outlives
 * the panel, which Radix unmounts when the user switches tabs (e.g. the
 * stale_interaction action opens the Notes tab), so a remount can still
 * announce what an action resolved. One slot: a newly opened contact reads null.
 */
export interface ProfileGapMemory {
  read: (contactId: string) => GapType[] | null;
  write: (contactId: string, gapTypes: GapType[]) => void;
}

export function diffGapTypes(
  previous: readonly GapType[],
  next: readonly GapType[]
): { appeared: GapType[]; resolved: GapType[] } {
  const before = new Set(previous);
  const after = new Set(next);
  return {
    appeared: next.filter((type) => !before.has(type)),
    resolved: previous.filter((type) => !after.has(type)),
  };
}

/**
 * The delta to announce. `orphan` groups the panel's other gaps, so a change
 * to it (dismissed, snoozed, restored, or resolved while hidden, which brings
 * its group back) is announced as that one change.
 */
export function announcedDelta(
  previous: readonly GapType[],
  next: readonly GapType[],
  {
    cause,
    hiddenOrphanResolved,
  }: {
    cause: GapDispositionAction | null;
    hiddenOrphanResolved: boolean;
  }
): { appeared: GapType[]; resolved: GapType[] } {
  if (hiddenOrphanResolved) return { appeared: [], resolved: ['orphan'] };
  const delta = diffGapTypes(previous, next);
  const touchesOrphan = [...delta.appeared, ...delta.resolved].includes(
    'orphan'
  );
  if (!cause || !touchesOrphan) return delta;
  const onlyOrphan = (types: GapType[]) => types.filter((t) => t === 'orphan');
  return {
    appeared: onlyOrphan(delta.appeared),
    resolved: onlyOrphan(delta.resolved),
  };
}

export function useProfileGaps(
  contactId: string,
  refreshKey = 0,
  memory?: ProfileGapMemory
): UseProfileGapsResult {
  const [gaps, setGaps] = useState<GapSignalView[]>([]);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [status, setStatus] = useState<ProfileGapsStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<ProfileGapsDelta | null>(
    null
  );

  const requestSeq = useRef(0);
  const deltaSeq = useRef(0);
  // Last successful gap set for this contact; null means "no baseline yet".
  const baseline = useRef<GapType[] | null>(null);
  const orphanHidden = useRef(false);
  const pendingCause = useRef<GapDispositionAction | null>(null);
  // A settle refetch is owed: whichever load completes next (the settle one or
  // a newer one that superseded it) consumes the cause, and a failure drops it.
  const settleOwed = useRef(false);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  // `settle`: this refetch follows a disposition write, so it consumes the
  // pending cause even when nothing visible changed (a clear that restores an
  // older snooze), and a later unrelated delta is not mislabeled.
  const load = useCallback(
    async (settle = false) => {
      if (settle) settleOwed.current = true;
      const seq = ++requestSeq.current;
      // Keep the current list on screen while revalidating: unmounting every
      // item would drop keyboard focus (AC11). A first load or a retry after an
      // error shows loading.
      setStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));

      let result: Awaited<
        ReturnType<typeof intelligenceDirectClient.gapAnalysis>
      >;
      try {
        result = await intelligenceDirectClient.gapAnalysis({
          entityId: contactId,
          includeDismissed: true,
        });
      } catch (err) {
        result = {
          success: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }

      if (seq !== requestSeq.current) return; // stale contact or older request

      if (!result.success || !Array.isArray(result.data)) {
        pendingCause.current = null;
        settleOwed.current = false;
        setError(result.error ?? 'gap analysis failed');
        setStatus('error');
        return;
      }

      const next = result.data.filter((g) => !g.disposition);
      const nextTypes = next.map((g) => g.gapType);
      const rawOrphan = result.data.find((g) => g.gapType === 'orphan');
      const hiddenOrphanResolved = orphanHidden.current && !rawOrphan;
      orphanHidden.current = Boolean(rawOrphan?.disposition);
      const previous = baseline.current;
      baseline.current = nextTypes;
      memoryRef.current?.write(contactId, nextTypes);
      setGaps(next);
      // Gaps grouped under a hidden orphan are one disposition, counted once.
      setHiddenCount(
        orphanHidden.current ? 1 : result.data.length - next.length
      );
      setError(null);
      setStatus('ready');

      if (previous) {
        const cause = pendingCause.current;
        const { appeared, resolved } = announcedDelta(previous, nextTypes, {
          cause,
          hiddenOrphanResolved,
        });
        if (appeared.length > 0 || resolved.length > 0) {
          pendingCause.current = null;
          deltaSeq.current += 1;
          setAnnouncement({
            appeared,
            resolved,
            sequence: deltaSeq.current,
            ...(cause && { cause }),
          });
        }
      }
      if (settleOwed.current) {
        pendingCause.current = null;
        settleOwed.current = false;
      }
    },
    [contactId]
  );

  // A newly opened contact starts silent; a remount of the same contact diffs
  // against the host's memory of its last successful set.
  useEffect(() => {
    baseline.current = memoryRef.current?.read(contactId) ?? null;
    orphanHidden.current = false;
    pendingCause.current = null;
    settleOwed.current = false;
    setGaps([]);
    setHiddenCount(0);
    setStatus('loading');
    setAnnouncement(null);
  }, [contactId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    return dataService.subscribe('contact', (changes: Change[]) => {
      // A delete of this contact would only flash the error state.
      const relevant = changes.some(
        (change) =>
          change.entityId === contactId && change.operation !== 'deleted'
      );
      if (relevant) {
        void load();
      }
    });
  }, [contactId, load]);

  // Invalidate any in-flight request on unmount.
  useEffect(
    () => () => {
      requestSeq.current += 1;
    },
    []
  );

  const refetch = useCallback(() => {
    void load();
  }, [load]);

  const markDisposition = useCallback((action: GapDispositionAction | null) => {
    pendingCause.current = action;
  }, []);

  const settleDisposition = useCallback(() => {
    void load(true);
  }, [load]);

  return {
    gaps,
    hiddenCount,
    status,
    error,
    refetch,
    announcement,
    markDisposition,
    settleDisposition,
  };
}
