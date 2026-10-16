// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapDispositions — Story 49.4.
 *
 * Dismiss, snooze and undo for the Profile Gaps panel, through
 * `intelligenceDirectClient.gapDisposition`. Nothing is hidden optimistically:
 * the list changes only when the refetch after a successful write says so, so
 * a failed write leaves the gap on screen and reports `failure`. The last
 * dismiss or snooze stays undoable until the next action or another contact.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import type {
  GapDispositionAction,
  GapType,
} from '../../../ipc/operations/intelligenceOperations';

/** Snooze windows offered by the panel, in whole days (the backend allows 1–365). */
export const SNOOZE_DAY_OPTIONS = [7, 30, 90] as const;

export interface GapDispositionOutcome {
  gapType: GapType;
  action: GapDispositionAction;
  snoozeDays?: number;
}

export interface UseGapDispositionsResult {
  /** The gap whose write is in flight; every control is disabled meanwhile. */
  pendingGap: GapType | null;
  /** The last write that failed, shown until the next action. */
  failure: GapDispositionOutcome | null;
  /** The last dismiss or snooze, undoable. */
  lastAction: GapDispositionOutcome | null;
  dismiss: (gapType: GapType) => Promise<boolean>;
  snooze: (gapType: GapType, days: number) => Promise<boolean>;
  undo: () => Promise<boolean>;
  closeNotice: () => void;
}

interface Refresh {
  /** Labels the next announced delta with the action (null clears it). */
  markDisposition: (action: GapDispositionAction | null) => void;
  /** Refetches the gaps after a successful write. */
  settleDisposition: () => void;
}

export function useGapDispositions(
  contactId: string,
  { markDisposition, settleDisposition }: Refresh
): UseGapDispositionsResult {
  const [pendingGap, setPendingGap] = useState<GapType | null>(null);
  const [failure, setFailure] = useState<GapDispositionOutcome | null>(null);
  const [lastAction, setLastAction] = useState<GapDispositionOutcome | null>(
    null
  );
  // Drops a write result that lands after the user switched contact.
  const contactRef = useRef(contactId);
  contactRef.current = contactId;
  // One write at a time: overlapping writes would race their refetches and
  // relabel each other's announcement.
  const writing = useRef(false);

  useEffect(() => {
    setPendingGap(null);
    setFailure(null);
    setLastAction(null);
  }, [contactId]);

  const record = useCallback(
    async (outcome: GapDispositionOutcome): Promise<boolean> => {
      if (writing.current) return false;
      writing.current = true;
      const forContact = contactId;
      setPendingGap(outcome.gapType);
      setFailure(null);
      markDisposition(outcome.action);

      let ok: boolean;
      try {
        const result = await intelligenceDirectClient.gapDisposition({
          entityId: forContact,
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
      if (contactRef.current !== forContact) return false;

      setPendingGap(null);
      if (!ok) {
        markDisposition(null);
        setFailure(outcome);
        return false;
      }
      settleDisposition();
      setLastAction(outcome.action === 'clear' ? null : outcome);
      return true;
    },
    [contactId, markDisposition, settleDisposition]
  );

  const dismiss = useCallback(
    (gapType: GapType) => record({ gapType, action: 'dismiss' }),
    [record]
  );

  const snooze = useCallback(
    (gapType: GapType, days: number) =>
      record({ gapType, action: 'snooze', snoozeDays: days }),
    [record]
  );

  const undo = useCallback(
    (): Promise<boolean> =>
      lastAction
        ? record({ gapType: lastAction.gapType, action: 'clear' })
        : Promise.resolve(false),
    [lastAction, record]
  );

  const closeNotice = useCallback(() => {
    setLastAction(null);
    setFailure(null);
  }, []);

  return {
    pendingGap,
    failure,
    lastAction,
    dismiss,
    snooze,
    undo,
    closeNotice,
  };
}
