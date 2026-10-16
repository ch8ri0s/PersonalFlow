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
 * The list is rendered in received order: the service already sorts it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import { dataService, type Change } from '../../../services/UnifiedDataService';
import { filterKnownGaps } from './profileGapPayload';
import type {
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
}

export interface UseProfileGapsResult {
  gaps: GapSignalView[];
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

type GapResult = Awaited<
  ReturnType<typeof intelligenceDirectClient.gapAnalysis>
>;

async function fetchGaps(contactId: string): Promise<GapResult> {
  try {
    return await intelligenceDirectClient.gapAnalysis({ entityId: contactId });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function useProfileGaps(
  contactId: string,
  refreshKey = 0,
  memory?: ProfileGapMemory
): UseProfileGapsResult {
  // A remount of the same contact starts from the host's last list.
  // Read once, on the first render (a lazily initialised ref).
  const seedRef = useRef<GapSignalView[] | null | undefined>(undefined);
  if (seedRef.current === undefined) {
    seedRef.current = memory?.read(contactId) ?? null;
  }
  const seed = seedRef.current;
  const [gaps, setGaps] = useState<GapSignalView[]>(seed ?? []);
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

  const requestSeq = useRef(0);
  const deltaSeq = useRef(0);
  // Last successful gap set for this contact; null means "no baseline yet".
  const baseline = useRef<GapType[] | null>(
    seed ? seed.map((g) => g.gapType) : null
  );
  const warnedUnknown = useRef(new Set<string>());
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  // Single flight: the contact whose request is running, and whether another
  // trigger arrived meanwhile (served by one trailing request). Each loop owns
  // its slot object, so a loop superseded by a contact switch (A→B→A) neither
  // loops on nor clears the slot of the loop that replaced it.
  const inFlight = useRef<{ contactId: string } | null>(null);
  const trailing = useRef(false);
  const mounted = useRef(true);

  /** One request; returns without effect when a newer request superseded it. */
  const runOnce = useCallback(async () => {
    const seq = ++requestSeq.current;
    // Keep the current list on screen while revalidating: unmounting every
    // item would drop keyboard focus (AC11). A first load or a retry after an
    // error shows loading.
    if (statusRef.current !== 'ready') setStatus('loading');

    const result = await fetchGaps(contactId);
    if (seq !== requestSeq.current) return; // stale contact or older request

    const fail = (message: string) => {
      if (statusRef.current === 'ready' && baseline.current !== null) {
        setRefreshError(message); // keep the known-good list
        return;
      }
      setError(message);
      setStatus('error');
    };

    if (!result.success || !Array.isArray(result.data)) {
      fail(result.error ?? 'gap analysis failed');
      return;
    }

    const next = filterKnownGaps(result.data, warnedUnknown.current);
    // Gaps exist but none is renderable: never claim the profile is complete.
    if (next.length === 0 && result.data.length > 0) {
      fail('no recognised gap in the result');
      return;
    }
    const nextTypes = next.map((g) => g.gapType);
    const previous = baseline.current;
    baseline.current = nextTypes;
    memoryRef.current?.write(contactId, next);
    setGaps(next);
    setError(null);
    setRefreshError(null);
    setStatus('ready');

    if (previous) {
      const { appeared, resolved } = diffGapTypes(previous, nextTypes);
      if (appeared.length > 0 || resolved.length > 0) {
        deltaSeq.current += 1;
        setAnnouncement({ appeared, resolved, sequence: deltaSeq.current });
      }
    }
  }, [contactId, setStatus]);

  const load = useCallback(async () => {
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
        await runOnce();
        if (trailing.current && inFlight.current === slot && mounted.current) {
          return drain();
        }
      };
      await drain();
    } finally {
      if (inFlight.current === slot) inFlight.current = null;
    }
  }, [contactId, runOnce]);

  // A newly opened contact starts from the host's memory if it has one,
  // silent otherwise. The mount already seeded state from it.
  const previousContactId = useRef(contactId);
  useEffect(() => {
    if (previousContactId.current === contactId) return;
    previousContactId.current = contactId;
    const remembered = memoryRef.current?.read(contactId) ?? null;
    baseline.current = remembered ? remembered.map((g) => g.gapType) : null;
    setGaps(remembered ?? []);
    setStatus(remembered ? 'ready' : 'loading');
    setError(null);
    setRefreshError(null);
    setAnnouncement(null);
  }, [contactId, setStatus]);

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

  // Invalidate any in-flight request, and its trailing request, on unmount.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestSeq.current += 1;
    };
  }, []);

  const refetch = useCallback(() => {
    void load();
  }, [load]);

  return { gaps, status: statusState, error, refreshError, refetch, announcement };
}
