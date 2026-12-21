// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: which of the visible list rows are Sensitive, over a batch
 * `kg:sensitivity:getMany` (≤500 ids per call). Feeds the lock indicator in
 * the contact and company lists without adding a field to the list rows.
 * Refetches when a `kg:change` of `entityKind` touches a visible id.
 * Latest-wins: a slower, older response never overwrites a newer one.
 *
 * A failed chunk never drops locks: its ids keep their last known state, a
 * warning is logged, and the load is retried ONCE after
 * {@link SENSITIVITY_RETRY_MS} (a timer, not the next `kg:change`, so a quiet
 * list still recovers). A later `kg:change` refetches as usual.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sensitivityClient } from '../../ipc/clients';
import { dataService } from '../../services/UnifiedDataService';
import { changeTouches } from '../../services/unifiedData/changeTouches';
import type { Change } from '../../services/unifiedData/UnifiedDataFacade.types';
import { logger } from '../../utils/logger';
import type { SensitivityEntityKind } from './useEntitySensitivity';

/** `kg:sensitivity:getMany` accepts at most this many ids per call. */
export const SENSITIVITY_BATCH = 500;
/** Delay before the single retry of a load that had a failed chunk. */
export const SENSITIVITY_RETRY_MS = 2000;

const EMPTY: ReadonlySet<string> = new Set();

function touchesAny(change: Change, ids: readonly string[]): boolean {
  return ids.some((id) => changeTouches(change, id));
}

function chunksOf(ids: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += SENSITIVITY_BATCH) {
    chunks.push(ids.slice(start, start + SENSITIVITY_BATCH));
  }
  return chunks;
}

/** One chunk's sensitive ids, or null when the read failed. */
async function fetchChunk(chunk: string[]): Promise<string[] | null> {
  try {
    const result = await sensitivityClient.getMany({ entityIds: chunk });
    // A reply whose data is not a list is a failed read, never a crash.
    return result.success && Array.isArray(result.data) ? result.data : null;
  } catch {
    return null;
  }
}

export function useSensitiveIds(
  ids: readonly string[],
  entityKind: SensitivityEntityKind
): ReadonlySet<string> {
  const [sensitiveIds, setSensitiveIds] = useState<ReadonlySet<string>>(EMPTY);
  const known = useRef<ReadonlySet<string>>(EMPTY);
  const seq = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = ids.join('\n');

  const publish = useCallback((next: ReadonlySet<string>) => {
    known.current = next;
    setSensitiveIds(next);
  }, []);

  const clearRetry = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  const load = useCallback(
    async (isRetry = false) => {
      // A newer load supersedes any pending retry (no orphaned timers).
      clearRetry();
      seq.current += 1;
      const ticket = seq.current;
      const all = key === '' ? [] : key.split('\n');
      if (all.length === 0) {
        publish(EMPTY);
        return;
      }
      const chunks = chunksOf(all);
      const results = await Promise.all(chunks.map(fetchChunk));
      if (ticket !== seq.current) return;

      const next = new Set<string>();
      let failedChunks = 0;
      results.forEach((data, index) => {
        if (data === null) failedChunks += 1;
        // A failed chunk keeps each of its ids at its last known state.
        const source =
          data ?? chunks[index].filter((id) => known.current.has(id));
        for (const id of source) next.add(id);
      });
      publish(next);

      if (failedChunks === 0) return;
      logger.warn('Sensitivity lookup failed for part of the list', {
        failedChunks,
        willRetry: !isRetry,
      });
      if (!isRetry) {
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          void load(true);
        }, SENSITIVITY_RETRY_MS);
      }
    },
    [key, publish, clearRetry]
  );

  useEffect(() => {
    void load();
    return () => {
      // Invalidate an in-flight load too, so it can neither publish nor arm
      // a retry after the ids change or the hook unmounts.
      seq.current += 1;
      clearRetry();
    };
  }, [load, clearRetry]);

  useEffect(() => {
    if (key === '') return undefined;
    const visible = key.split('\n');
    return dataService.subscribe(entityKind, (changes) => {
      if (changes.some((change) => touchesAny(change, visible))) {
        void load();
      }
    });
  }, [key, entityKind, load]);

  return sensitiveIds;
}
