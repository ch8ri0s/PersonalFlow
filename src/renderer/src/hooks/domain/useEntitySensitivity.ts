// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: the "Keep private from AI assistants" flag of one contact or
 * company, over `kg:sensitivity:get|set`. Refetches when a `kg:change` for
 * this entity arrives (the main process emits one after every committed
 * change, including merge carry-over and undo). Latest-wins: a slower, older
 * response never overwrites a newer one.
 *
 * The ONLY renderer caller of `sensitivityClient.set` (pinned by
 * `tests/unit/architecture/sensitivity-single-writer.test.ts`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sensitivityClient } from '../../ipc/clients';
import { dataService } from '../../services/UnifiedDataService';
import { changeTouches } from '../../services/unifiedData/changeTouches';

export type SensitivityEntityKind = 'contact' | 'company';

export interface UseEntitySensitivityResult {
  /** `null` until the first load resolves. */
  sensitive: boolean | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  /** Persist the flag. Resolves false (state unchanged) when the save fails. */
  setSensitive: (next: boolean) => Promise<boolean>;
}

export function useEntitySensitivity(
  entityId: string | undefined,
  entityKind: SensitivityEntityKind
): UseEntitySensitivityResult {
  const [sensitive, setSensitiveState] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(entityId));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!entityId) return;
    seq.current += 1;
    const ticket = seq.current;
    const result = await sensitivityClient.get({ entityId });
    if (ticket !== seq.current) return;
    if (result.success && result.data) {
      setSensitiveState(result.data.sensitive);
      setError(null);
    } else {
      setError(result.error ?? 'unknown error');
    }
    setIsLoading(false);
  }, [entityId]);

  useEffect(() => {
    setSensitiveState(null);
    setIsLoading(Boolean(entityId));
    void load();
  }, [entityId, load]);

  useEffect(() => {
    if (!entityId) return undefined;
    return dataService.subscribe(entityKind, (changes) => {
      if (changes.some((change) => changeTouches(change, entityId))) {
        void load();
      }
    });
  }, [entityId, entityKind, load]);

  const setSensitive = useCallback(
    async (next: boolean) => {
      if (!entityId) return false;
      setIsSaving(true);
      try {
        const result = await sensitivityClient.set({
          entityId,
          sensitive: next,
        });
        if (!result.success || !result.data) {
          setError(result.error ?? 'unknown error');
          return false;
        }
        // Invalidate any in-flight read so it cannot revert the saved value.
        seq.current += 1;
        setSensitiveState(result.data.sensitive);
        setError(null);
        return true;
      } finally {
        setIsSaving(false);
      }
    },
    [entityId]
  );

  return { sensitive, isLoading, isSaving, error, setSensitive };
}
