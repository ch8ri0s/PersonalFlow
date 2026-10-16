// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapReview — Story 49.5.
 *
 * One page of the prioritized "What to Fix" list through
 * `intelligenceDirectClient.gapReview` (the single snake_case → camelCase
 * point). The backend already orders, pages and suppresses; nothing here
 * re-sorts or re-filters.
 *
 * Recomputes are coalesced: `requestRecompute` (inline actions, dispositions)
 * and `kg:change` for listed contacts collect ids for
 * {@link RECOMPUTE_COALESCE_MS}, then ONE page load carries them all as
 * `focusEntityIds`, and each contact's before/after gap sets give its delta
 * (AC7). A disposition's write and its own `kg:change` therefore cost one
 * load. A recompute that fails keeps the last known list and marks those
 * contacts (AC8); one that a newer load supersedes drops its causes. A
 * deleted contact is refreshed silently. Only a failed first load shows the
 * error state; a later failure keeps the list with `pageError`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { intelligenceDirectClient } from '../../../ipc/clients';
import { dataService, type Change } from '../../../services/UnifiedDataService';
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

export type GapReviewStatus = 'loading' | 'error' | 'ready';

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

export interface UseGapReviewOptions {
  /** Page to open on (from the URL); out of range steps back to the last. */
  initialPage?: number;
  /** Called with the page actually shown after each successful load. */
  onPageChange?: (page: number) => void;
}

export interface UseGapReviewResult {
  items: GapReviewItemView[];
  page: number;
  /** From the response, never assumed. */
  pageSize: number;
  totalContacts: number;
  /** `error` only when nothing has loaded yet. */
  status: GapReviewStatus;
  error: string | null;
  /** A page change or refetch failed after the list loaded; the list stays. */
  pageError: string | null;
  /** A page change or refetch is in flight. */
  busy: boolean;
  refetch: () => void;
  goToPage: (page: number) => void;
  /** Queue a recompute of one contact, served with others in one load. */
  requestRecompute: (entityId: string, cause?: GapDispositionAction) => void;
  /** Contacts whose last recompute failed; their last known gaps stay shown. */
  recomputeFailed: ReadonlySet<string>;
  /** Contacts the last successful recompute served. */
  settled: { ids: string[]; sequence: number } | null;
  announcement: GapReviewAnnouncement | null;
}

type ReviewResult = Awaited<
  ReturnType<typeof intelligenceDirectClient.gapReview>
>;

interface RecomputeQueue {
  causes: Map<string, GapDispositionAction | undefined>;
  silent: Set<string>;
}

const emptyQueue = (): RecomputeQueue => ({
  causes: new Map(),
  silent: new Set(),
});

async function fetchPage(
  page: number,
  focusEntityIds?: string[]
): Promise<ReviewResult> {
  try {
    return await intelligenceDirectClient.gapReview({
      page,
      ...(focusEntityIds && focusEntityIds.length > 0 && { focusEntityIds }),
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function isPage(data: unknown): data is GapReviewPageView {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as GapReviewPageView).items)
  );
}

const errorText = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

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

export function useGapReview({
  initialPage = 1,
  onPageChange,
}: UseGapReviewOptions = {}): UseGapReviewResult {
  const [items, setItems] = useState<GapReviewItemView[]>([]);
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(0);
  const [totalContacts, setTotalContacts] = useState(0);
  const [status, setStatus] = useState<GapReviewStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recomputeFailed, setRecomputeFailed] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [settled, setSettled] = useState<UseGapReviewResult['settled']>(null);
  const [announcement, setAnnouncement] =
    useState<GapReviewAnnouncement | null>(null);

  const requestSeq = useRef(0);
  const sequence = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const loaded = useRef(false);
  // The page the newest load asked for: a recompute reloads it, so it never
  // undoes a page change still in flight.
  const targetPage = useRef(initialPage);
  const queue = useRef<RecomputeQueue>(emptyQueue());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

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

  const applyPage = useCallback((data: GapReviewPageView) => {
    loaded.current = true;
    targetPage.current = data.page;
    setItems(data.items);
    setTotalContacts(data.totalContacts);
    setPage(data.page);
    setPageSize(data.pageSize);
    setError(null);
    setPageError(null);
    setBusy(false);
    setStatus('ready');
    onPageChangeRef.current?.(data.page);
  }, []);

  /** Loads `target`, stepping back when it emptied out; null when superseded. */
  const loadPage = useCallback(
    async (
      target: number,
      focusIds?: string[]
    ): Promise<GapReviewPageView | null> => {
      const seq = ++requestSeq.current;
      let result = await fetchPage(target, focusIds);
      if (seq !== requestSeq.current) return null;
      const first = result.success && isPage(result.data) ? result.data : null;
      if (first?.items.length === 0 && target > 1) {
        const last = Math.max(
          1,
          Math.ceil(first.totalContacts / first.pageSize)
        );
        if (last < target) {
          result = await fetchPage(last, focusIds);
          if (seq !== requestSeq.current) return null;
        }
      }
      if (!result.success || !isPage(result.data)) {
        throw new Error(result.error ?? 'gap review failed');
      }
      return result.data;
    },
    []
  );

  const load = useCallback(
    async (target: number) => {
      targetPage.current = target;
      if (loaded.current) setBusy(true);
      else setStatus('loading');
      try {
        const data = await loadPage(target);
        if (data) applyPage(data);
      } catch (err) {
        setBusy(false);
        if (loaded.current) {
          setPageError(errorText(err));
        } else {
          setError(errorText(err));
          setStatus('error');
        }
      }
    },
    [loadPage, applyPage]
  );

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
  }, [loadPage, applyPage, setFailed]);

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
    void load(initialPage);
    // Seeded once; later page changes go through goToPage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  useEffect(() => {
    return dataService.subscribe('contact', (changes: Change[]) => {
      const listed = new Set(itemsRef.current.map((i) => i.entityId));
      for (const change of changes) {
        if (!listed.has(change.entityId)) continue;
        // A deleted contact just leaves; it did not have its gaps fixed.
        enqueue(change.entityId, undefined, change.operation === 'deleted');
      }
    });
  }, [enqueue]);

  // Invalidate in-flight requests and the pending batch on unmount.
  useEffect(
    () => () => {
      requestSeq.current += 1;
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const refetch = useCallback(() => {
    void load(targetPage.current);
  }, [load]);

  const goToPage = useCallback(
    (target: number) => {
      void load(Math.max(1, target));
    },
    [load]
  );

  return {
    items,
    page,
    pageSize,
    totalContacts,
    status,
    error,
    pageError,
    busy,
    refetch,
    goToPage,
    requestRecompute,
    recomputeFailed,
    settled,
    announcement,
  };
}
