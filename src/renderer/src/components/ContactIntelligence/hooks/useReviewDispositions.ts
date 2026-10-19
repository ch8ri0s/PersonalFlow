// SPDX-License-Identifier: EUPL-1.2
/**
 * useReviewDispositions — Story 49.5. Dismiss, snooze and undo on the
 * "What to Fix" list, through the same `gapDisposition` channel as the 49.4
 * panel (`useGapDispositions`), but held at list level and keyed by contact:
 * the Undo bar must outlive a row whose last gap was just hidden.
 *
 * Nothing is hidden optimistically. A successful write calls `onSettled`,
 * whose recompute (coalesced with the write's own `kg:change`) updates the
 * list; a failed write keeps the gap and reports `failure`. One write at a
 * time across the list.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import type {
  GapDispositionAction,
  GapType,
} from '../../../ipc/operations/intelligenceOperations';
import type { GapDispositionOutcome } from './useGapDispositions';

export interface ReviewDispositionOutcome extends GapDispositionOutcome {
  entityId: string;
  /** The row's name at write time; the row may be gone when it is shown. */
  displayName: string;
}

export interface UseReviewDispositionsResult {
  /** The write in flight; every row's controls wait for it. */
  pending: ReviewDispositionOutcome | null;
  failure: ReviewDispositionOutcome | null;
  /** The last dismiss or snooze, undoable even after its row left. */
  lastAction: ReviewDispositionOutcome | null;
  dismiss: (entityId: string, displayName: string, gapType: GapType) => void;
  snooze: (
    entityId: string,
    displayName: string,
    gapType: GapType,
    days: number
  ) => void;
  undo: () => Promise<boolean>;
  closeNotice: () => void;
}

export function useReviewDispositions(
  onSettled: (entityId: string, action: GapDispositionAction) => void
): UseReviewDispositionsResult {
  const [pending, setPending] = useState<ReviewDispositionOutcome | null>(null);
  const [failure, setFailure] = useState<ReviewDispositionOutcome | null>(null);
  const [lastAction, setLastAction] = useState<ReviewDispositionOutcome | null>(
    null
  );
  const writing = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  const record = useCallback(
    async (outcome: ReviewDispositionOutcome): Promise<boolean> => {
      if (writing.current) return false;
      writing.current = true;
      setPending(outcome);
      setFailure(null);
      let ok: boolean;
      try {
        const result = await intelligenceDirectClient.gapDisposition({
          entityId: outcome.entityId,
          gapType: outcome.gapType,
          action: outcome.action,
          ...(outcome.snoozeDays !== undefined && {
            snoozeDays: outcome.snoozeDays,
          }),
        });
        ok = result.success;
      } catch {
        ok = false;
      } finally {
        writing.current = false;
      }
      if (!mounted.current) return false;
      setPending(null);
      if (!ok) {
        setFailure(outcome);
        return false;
      }
      onSettled(outcome.entityId, outcome.action);
      setLastAction(outcome.action === 'clear' ? null : outcome);
      return true;
    },
    [onSettled]
  );

  const dismiss = useCallback(
    (entityId: string, displayName: string, gapType: GapType) =>
      void record({ entityId, displayName, gapType, action: 'dismiss' }),
    [record]
  );

  const snooze = useCallback(
    (entityId: string, displayName: string, gapType: GapType, days: number) =>
      void record({
        entityId,
        displayName,
        gapType,
        action: 'snooze',
        snoozeDays: days,
      }),
    [record]
  );

  const undo = useCallback(() => {
    if (!lastAction) return Promise.resolve(false);
    return record({
      entityId: lastAction.entityId,
      displayName: lastAction.displayName,
      gapType: lastAction.gapType,
      action: 'clear',
    });
  }, [lastAction, record]);

  const closeNotice = useCallback(() => {
    setLastAction(null);
    setFailure(null);
  }, []);

  return { pending, failure, lastAction, dismiss, snooze, undo, closeNotice };
}
