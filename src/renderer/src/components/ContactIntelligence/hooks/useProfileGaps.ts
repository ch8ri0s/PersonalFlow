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
 *   successful results, so the live region never re-reads the whole list;
 * - drops items whose gap type or severity this renderer does not know;
 * - keeps the last good list when a background refresh fails (`refreshError`);
 * - runs one request at a time, coalescing any burst of triggers into at most
 *   one trailing request;
 * - seeds a remount of the same contact from the host's memory, so a tab
 *   round-trip starts `ready` and revalidates silently.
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import { dataService, type Change } from '../../../services/UnifiedDataService';
import { changeTouches } from '../../../services/unifiedData/changeTouches';
import {
  filterKnownGaps,
  splitDispositions,
  type VisibleGaps,
} from './profileGapPayload';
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
  /** Dispositions hiding gaps (Story 49.4); see `splitDispositions`. */
  hiddenCount: number;
  status: ProfileGapsStatus;
  /** Set when the status is `error` (nothing to show). */
  error: string | null;
  /**
   * Set when a refresh failed while a list was already shown: the list stays
   * `ready` and the panel shows a non-blocking hint with Retry.
   */
  refreshError: string | null;
  refetch: () => void;
  /** Null until a successful refetch changes the gap set; the first load is silent. */
  announcement: ProfileGapsDelta | null;
  /** Names the disposition about to be written (null when it failed). */
  markDisposition: (action: GapDispositionAction | null) => void;
  /** Refetch after a successful disposition write. */
  settleDisposition: () => void;
}

/**
 * Host-held record of the last successful gap list for one contact. It
 * outlives the panel, which Radix unmounts when the user switches tabs (e.g.
 * the stale_interaction action opens the Notes tab), so a remount can start
 * from that list and still announce what an action resolved. One slot: a newly
 * opened contact reads null.
 */
export interface ProfileGapMemory {
  read: (contactId: string) => GapSignalView[] | null;
  write: (contactId: string, gaps: GapSignalView[]) => void;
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

/**
 * The cause of the next announced delta (Story 49.4). `mark` names the
 * disposition being written; `settle(seq)` says the refetch owed after the
 * write is any request numbered above `seq`. A changed result consumes the
 * cause; so does the owed request (even with nothing visible changed, e.g. a
 * clear that restores an older snooze), succeeded or failed, so a later
 * unrelated delta is never mislabeled. A request already in flight before the
 * write cannot consume an owed cause on its own.
 */
function useDispositionCause() {
  const cause = useRef<GapDispositionAction | null>(null);
  const owedAfter = useRef<number | null>(null);
  const mark = useCallback((action: GapDispositionAction | null) => {
    cause.current = action;
    if (action === null) owedAfter.current = null;
  }, []);
  const settle = useCallback((seq: number) => {
    owedAfter.current = seq;
  }, []);
  /** The cause for request `seq`'s delta, consuming it when due. */
  const take = useCallback((seq: number, changed: boolean) => {
    const current = cause.current;
    const owed = owedAfter.current !== null && seq > owedAfter.current;
    if (changed || owed) {
      cause.current = null;
      if (owed) owedAfter.current = null;
    }
    return changed ? current : null;
  }, []);
  const reset = useCallback(() => {
    cause.current = null;
    owedAfter.current = null;
  }, []);
  return useMemo(
    () => ({ mark, settle, take, reset }),
    [mark, settle, take, reset]
  );
}

type GapResult = Awaited<
  ReturnType<typeof intelligenceDirectClient.gapAnalysis>
>;

async function fetchGaps(contactId: string): Promise<GapResult> {
  try {
    return await intelligenceDirectClient.gapAnalysis({
      entityId: contactId,
      includeDismissed: true,
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * The panel's state for one contact: seeded from the host's memory on mount,
 * reset (from that memory, or loading) when the contact changes. `show` puts
 * a successful result on screen and returns the baseline it replaced; `fail`
 * keeps a known-good list (`refreshError`) or shows the error state.
 */
function useProfileGapState(
  contactId: string,
  memory: ProfileGapMemory | undefined,
  onContactSwitch: () => void
) {
  // A remount of the same contact starts from the host's last list.
  // Read once, on the first render (a lazily initialised ref).
  const seedRef = useRef<GapSignalView[] | null | undefined>(undefined);
  if (seedRef.current === undefined) {
    seedRef.current = memory?.read(contactId) ?? null;
  }
  const seed = seedRef.current;
  const [gaps, setGaps] = useState<GapSignalView[]>(seed ?? []);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [statusState, setStatusState] = useState<ProfileGapsStatus>(
    seed ? 'ready' : 'loading'
  );
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<ProfileGapsDelta | null>(
    null
  );

  const statusRef = useRef<ProfileGapsStatus>(statusState);
  const setStatus = useCallback((next: ProfileGapsStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  // Last successful gap set for this contact; null means "no baseline yet".
  const baseline = useRef<GapType[] | null>(
    seed ? seed.map((g) => g.gapType) : null
  );
  const orphanHidden = useRef(false);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  const fail = useCallback(
    (message: string) => {
      if (statusRef.current === 'ready' && baseline.current !== null) {
        setRefreshError(message); // keep the known-good list
        return;
      }
      setError(message);
      setStatus('error');
    },
    [setStatus]
  );

  const show = useCallback(
    (visible: VisibleGaps) => {
      const hiddenOrphanResolved = orphanHidden.current && !visible.hasOrphan;
      orphanHidden.current = visible.orphanHidden;
      const next = visible.open;
      const nextTypes = next.map((g) => g.gapType);
      const previous = baseline.current;
      baseline.current = nextTypes;
      memoryRef.current?.write(contactId, next);
      setGaps(next);
      setHiddenCount(visible.hiddenCount);
      setError(null);
      setRefreshError(null);
      setStatus('ready');
      return { previous, nextTypes, hiddenOrphanResolved };
    },
    [contactId, setStatus]
  );

  // A newly opened contact starts from the host's memory if it has one,
  // silent otherwise. The mount already seeded state from it.
  const previousContactId = useRef(contactId);
  useEffect(() => {
    if (previousContactId.current === contactId) return;
    previousContactId.current = contactId;
    const remembered = memoryRef.current?.read(contactId) ?? null;
    baseline.current = remembered ? remembered.map((g) => g.gapType) : null;
    setGaps(remembered ?? []);
    setHiddenCount(0);
    orphanHidden.current = false;
    onContactSwitch();
    setStatus(remembered ? 'ready' : 'loading');
    setError(null);
    setRefreshError(null);
    setAnnouncement(null);
  }, [contactId, setStatus, onContactSwitch]);

  return {
    view: {
      gaps,
      hiddenCount,
      status: statusState,
      error,
      refreshError,
      announcement,
    },
    statusRef,
    setStatus,
    setAnnouncement,
    fail,
    show,
  };
}

/**
 * Single flight: one `run` at a time per contact; triggers that arrive
 * meanwhile are served by one trailing run. Each loop owns its slot object, so
 * a loop superseded by a contact switch (A→B→A) neither loops on nor clears
 * the slot of the loop that replaced it.
 */
function useSingleFlightLoad(contactId: string, run: () => Promise<void>) {
  const inFlight = useRef<{ contactId: string } | null>(null);
  const trailing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return useCallback(async () => {
    if (inFlight.current?.contactId === contactId) {
      trailing.current = true;
      return;
    }
    const slot = { contactId };
    inFlight.current = slot;
    try {
      // Run again for a trailing trigger, but only while this run owns the
      // slot and the hook is mounted.
      const drain = async (): Promise<void> => {
        trailing.current = false;
        await run();
        if (trailing.current && inFlight.current === slot && mounted.current) {
          return drain();
        }
      };
      await drain();
    } finally {
      if (inFlight.current === slot) inFlight.current = null;
    }
  }, [contactId, run]);
}

/**
 * The delta a successful result announces, or null when nothing visible
 * changed (or there was no baseline). `takeCause` is always consulted, so an
 * owed disposition cause is consumed even when nothing changed.
 */
function causedDelta(
  previous: readonly GapType[] | null,
  nextTypes: readonly GapType[],
  hiddenOrphanResolved: boolean,
  takeCause: (changed: boolean) => GapDispositionAction | null
): Omit<ProfileGapsDelta, 'sequence'> | null {
  const { appeared, resolved } = previous
    ? announcedDelta(previous, nextTypes, {
        cause: null,
        hiddenOrphanResolved,
      })
    : { appeared: [], resolved: [] };
  const changed = appeared.length > 0 || resolved.length > 0;
  const cause = takeCause(changed);
  if (!changed || !previous) return null;
  // Recompute with the cause: a disposition touching orphan collapses.
  const delta = announcedDelta(previous, nextTypes, {
    cause,
    hiddenOrphanResolved,
  });
  return { ...delta, ...(cause && { cause }) };
}

export function useProfileGaps(
  contactId: string,
  refreshKey = 0,
  memory?: ProfileGapMemory
): UseProfileGapsResult {
  const dispositionCause = useDispositionCause();
  const { view, statusRef, setStatus, setAnnouncement, fail, show } =
    useProfileGapState(contactId, memory, dispositionCause.reset);
  const requestSeq = useRef(0);
  const deltaSeq = useRef(0);
  const warnedUnknown = useRef(new Set<string>());

  /** One request; returns without effect when a newer request superseded it. */
  const runOnce = useCallback(async () => {
    const seq = ++requestSeq.current;
    // Keep the current list on screen while revalidating: unmounting every
    // item would drop keyboard focus (AC11). A first load or a retry after an
    // error shows loading.
    if (statusRef.current !== 'ready') setStatus('loading');

    const result = await fetchGaps(contactId);
    if (seq !== requestSeq.current) return; // stale contact or older request

    if (!result.success || !Array.isArray(result.data)) {
      dispositionCause.take(seq, false);
      fail(result.error ?? 'gap analysis failed');
      return;
    }

    const known = filterKnownGaps(result.data, warnedUnknown.current);
    // Gaps exist but none is renderable: never claim the profile is complete.
    if (known.length === 0 && result.data.length > 0) {
      dispositionCause.take(seq, false);
      fail('no recognised gap in the result');
      return;
    }
    const { previous, nextTypes, hiddenOrphanResolved } = show(
      splitDispositions(known)
    );
    const delta = causedDelta(
      previous,
      nextTypes,
      hiddenOrphanResolved,
      (changed) => dispositionCause.take(seq, changed)
    );
    if (delta) {
      deltaSeq.current += 1;
      setAnnouncement({ ...delta, sequence: deltaSeq.current });
    }
  }, [
    contactId,
    statusRef,
    setStatus,
    dispositionCause,
    fail,
    show,
    setAnnouncement,
  ]);

  const load = useSingleFlightLoad(contactId, runOnce);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    return dataService.subscribe('contact', (changes: Change[]) => {
      // A delete of this contact would only flash the error state.
      const relevant = changes.some(
        (change) =>
          changeTouches(change, contactId) && change.operation !== 'deleted'
      );
      if (relevant) {
        void load();
      }
    });
  }, [contactId, load]);

  // Invalidate any in-flight request, and its trailing request, on unmount.
  useEffect(
    () => () => {
      requestSeq.current += 1;
    },
    []
  );

  const refetch = useCallback(() => {
    void load();
  }, [load]);

  const settleDisposition = useCallback(() => {
    dispositionCause.settle(requestSeq.current);
    void load();
  }, [dispositionCause, load]);

  return {
    ...view,
    refetch,
    markDisposition: dispositionCause.mark,
    settleDisposition,
  };
}
