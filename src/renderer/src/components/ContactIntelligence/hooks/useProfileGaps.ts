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
 * The list is rendered in received order: the service already sorts it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import { dataService, type Change } from '../../../services/UnifiedDataService';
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
  error: string | null;
  refetch: () => void;
  /** Null until a successful refetch changes the gap set; the first load is silent. */
  announcement: ProfileGapsDelta | null;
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

export function useProfileGaps(
  contactId: string,
  refreshKey = 0,
  memory?: ProfileGapMemory
): UseProfileGapsResult {
  const [gaps, setGaps] = useState<GapSignalView[]>([]);
  const [status, setStatus] = useState<ProfileGapsStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<ProfileGapsDelta | null>(
    null
  );

  const requestSeq = useRef(0);
  const deltaSeq = useRef(0);
  // Last successful gap set for this contact; null means "no baseline yet".
  const baseline = useRef<GapType[] | null>(null);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  const load = useCallback(async () => {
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
      });
    } catch (err) {
      result = {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    if (seq !== requestSeq.current) return; // stale contact or older request

    if (!result.success || !Array.isArray(result.data)) {
      setError(result.error ?? 'gap analysis failed');
      setStatus('error');
      return;
    }

    const next = result.data;
    const nextTypes = next.map((g) => g.gapType);
    const previous = baseline.current;
    baseline.current = nextTypes;
    memoryRef.current?.write(contactId, nextTypes);
    setGaps(next);
    setError(null);
    setStatus('ready');

    if (previous) {
      const { appeared, resolved } = diffGapTypes(previous, nextTypes);
      if (appeared.length > 0 || resolved.length > 0) {
        deltaSeq.current += 1;
        setAnnouncement({ appeared, resolved, sequence: deltaSeq.current });
      }
    }
  }, [contactId]);

  // A newly opened contact starts silent; a remount of the same contact diffs
  // against the host's memory of its last successful set.
  useEffect(() => {
    baseline.current = memoryRef.current?.read(contactId) ?? null;
    setGaps([]);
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

  return { gaps, status, error, refetch, announcement };
}
