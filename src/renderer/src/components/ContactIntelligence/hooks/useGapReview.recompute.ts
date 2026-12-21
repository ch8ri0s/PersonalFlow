// SPDX-License-Identifier: EUPL-1.2
/**
 * Coalesced recomputes of the "What to Fix" list — Story 49.5, split out of
 * {@link useGapReview}.
 *
 * `requestRecompute` (inline actions, dispositions) and `kg:change` for listed
 * contacts collect ids for {@link RECOMPUTE_COALESCE_MS}, then ONE page load
 * carries them all as `focusEntityIds`, and each contact's before/after gap
 * sets give its delta (AC7). A recompute that fails marks those contacts
 * (AC8); one that a newer load supersedes drops its causes. A deleted contact
 * is refreshed silently.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { dataService, type Change } from '../../../services/UnifiedDataService';
import { changedIds } from '../../../services/unifiedData/changeTouches';
import type {
  GapDispositionAction,
  GapReviewItemView,
  GapReviewPageView,
  GapType,
} from '../../../ipc/operations/intelligenceOperations';
import { GAP_REVIEW_MAX_FOCUS_IDS } from '../../../../../shared/gapReviewLimits';
import { diffGapTypes } from './useProfileGaps';

/** How long recompute requests are collected before one load serves them. */
export const RECOMPUTE_COALESCE_MS = 250;

/** What changed for one contact after a recompute. */
export interface GapReviewDelta {
  entityId: string;
  displayName: string | null;
  appeared: GapType[];
  resolved: GapType[];
  /** The contact has no listed gap any more and left the list. */
  left: boolean;
  /** Set when the recompute follows a disposition recorded on this page. */
  cause?: GapDispositionAction;
}

/** The deltas of one recompute; `sequence` re-announces identical ones. */
export interface GapReviewAnnouncement {
  deltas: GapReviewDelta[];
  sequence: number;
}

/** Contacts the last successful recompute served. */
export type GapReviewSettled = { ids: string[]; sequence: number } | null;

export interface GapRecomputeDeps {
  /** Loads `target` with focus ids; null when superseded, throws on failure. */
  loadPage: (
    target: number,
    focusIds?: string[]
  ) => Promise<GapReviewPageView | null>;
  applyPage: (data: GapReviewPageView) => void;
  /** The page the newest load asked for: a recompute reloads it. */
  targetPage: RefObject<number>;
  /** The list currently shown, for before/after deltas. */
  itemsRef: RefObject<GapReviewItemView[]>;
  setBusy: (busy: boolean) => void;
}

interface RecomputeQueue {
  causes: Map<string, GapDispositionAction | undefined>;
  silent: Set<string>;
}

const emptyQueue = (): RecomputeQueue => ({
  causes: new Map(),
  silent: new Set(),
});

function deltaFor(
  before: GapReviewItemView | undefined,
  after: GapReviewItemView | null,
  cause: GapDispositionAction | undefined
): GapReviewDelta | null {
  const { appeared, resolved } = diffGapTypes(
    before?.gaps.map((g) => g.gapType) ?? [],
    after?.gaps.map((g) => g.gapType) ?? []
  );
  if (appeared.length === 0 && resolved.length === 0) return null;
  const entityId = (before ?? after)!.entityId;
  return {
    entityId,
    displayName: before?.displayName ?? after?.displayName ?? null,
    appeared,
    resolved,
    left: Boolean(before) && after === null,
    ...(cause && { cause }),
  };
}

export function useGapRecompute({
  loadPage,
  applyPage,
  targetPage,
  itemsRef,
  setBusy,
}: GapRecomputeDeps) {
  const [recomputeFailed, setRecomputeFailed] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [settled, setSettled] = useState<GapReviewSettled>(null);
  const [announcement, setAnnouncement] =
    useState<GapReviewAnnouncement | null>(null);
  const sequence = useRef(0);
  const queue = useRef<RecomputeQueue>(emptyQueue());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setFailed = useCallback((ids: string[], failed: boolean) => {
    setRecomputeFailed((prev) => {
      if (ids.every((id) => prev.has(id) === failed)) return prev;
      const next = new Set(prev);
      for (const id of ids) {
        if (failed) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const flush = useCallback(async () => {
    timer.current = null;
    const { causes, silent } = queue.current;
    queue.current = emptyQueue();
    const focusIds = [...causes.keys()].slice(0, GAP_REVIEW_MAX_FOCUS_IDS);
    if (focusIds.length === 0) return;
    const before = new Map(itemsRef.current.map((i) => [i.entityId, i]));
    let data: GapReviewPageView | null;
    try {
      data = await loadPage(targetPage.current, focusIds);
    } catch {
      setBusy(false);
      setFailed(focusIds, true);
      return;
    }
    if (!data) return; // superseded: its causes are dropped with this batch
    applyPage(data);
    setFailed(focusIds, false);
    sequence.current += 1;
    setSettled({ ids: focusIds, sequence: sequence.current });
    const deltas = (data.focus ?? [])
      .filter((f) => !silent.has(f.entityId))
      .map((f) =>
        deltaFor(before.get(f.entityId), f.item, causes.get(f.entityId))
      )
      .filter((d): d is GapReviewDelta => d !== null);
    if (deltas.length > 0) {
      setAnnouncement({ deltas, sequence: sequence.current });
    }
  }, [loadPage, applyPage, setFailed, targetPage, itemsRef, setBusy]);

  const enqueue = useCallback(
    (entityId: string, cause?: GapDispositionAction, silent = false) => {
      const q = queue.current;
      q.causes.set(entityId, cause ?? q.causes.get(entityId));
      if (silent) q.silent.add(entityId);
      if (!timer.current) {
        timer.current = setTimeout(() => void flush(), RECOMPUTE_COALESCE_MS);
      }
    },
    [flush]
  );

  const requestRecompute = useCallback(
    (entityId: string, cause?: GapDispositionAction) =>
      enqueue(entityId, cause),
    [enqueue]
  );

  useEffect(() => {
    return dataService.subscribe('contact', (changes: Change[]) => {
      const listed = new Set(itemsRef.current.map((i) => i.entityId));
      for (const change of changes) {
        for (const id of changedIds(change)) {
          if (!listed.has(id)) continue;
          // A deleted contact just leaves; it did not have its gaps fixed.
          enqueue(id, undefined, change.operation === 'deleted');
        }
      }
    });
  }, [enqueue, itemsRef]);

  // Drop the pending batch on unmount.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  return { requestRecompute, recomputeFailed, settled, announcement };
}
