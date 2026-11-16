// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: which of the visible list rows are Sensitive, over a batch
 * `kg:sensitivity:getMany` (≤500 ids per call). Feeds the lock indicator in
 * the contact and company lists without adding a field to the list rows.
 * Refetches when a `kg:change` of `entityKind` touches a visible id.
 * Latest-wins: a slower, older response never overwrites a newer one.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sensitivityClient } from '../../ipc/clients';
import { dataService } from '../../services/UnifiedDataService';
import { changeTouches } from '../../services/unifiedData/changeTouches';
import type { Change } from '../../services/unifiedData/UnifiedDataFacade.types';
import type { SensitivityEntityKind } from './useEntitySensitivity';

/** `kg:sensitivity:getMany` accepts at most this many ids per call. */
export const SENSITIVITY_BATCH = 500;

const EMPTY: ReadonlySet<string> = new Set();

function touchesAny(change: Change, ids: readonly string[]): boolean {
  return ids.some((id) => changeTouches(change, id));
}

export function useSensitiveIds(
  ids: readonly string[],
  entityKind: SensitivityEntityKind
): ReadonlySet<string> {
  const [sensitiveIds, setSensitiveIds] = useState<ReadonlySet<string>>(EMPTY);
  const seq = useRef(0);
  const key = ids.join('\n');

  const load = useCallback(async () => {
    seq.current += 1;
    const ticket = seq.current;
    const all = key === '' ? [] : key.split('\n');
    if (all.length === 0) {
      setSensitiveIds(EMPTY);
      return;
    }
    const chunks: string[][] = [];
    for (let start = 0; start < all.length; start += SENSITIVITY_BATCH) {
      chunks.push(all.slice(start, start + SENSITIVITY_BATCH));
    }
    const results = await Promise.all(
      chunks.map((chunk) => sensitivityClient.getMany({ entityIds: chunk }))
    );
    if (ticket !== seq.current) return;
    const next = new Set<string>();
    for (const result of results) {
      for (const id of result.data ?? []) next.add(id);
    }
    setSensitiveIds(next);
  }, [key]);

  useEffect(() => {
    void load();
  }, [load]);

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
