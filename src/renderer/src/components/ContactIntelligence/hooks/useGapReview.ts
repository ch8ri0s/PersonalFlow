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
import type {
  GapDispositionAction,
  GapReviewItemView,
  GapReviewPageView,
} from '../../../ipc/operations/intelligenceOperations';
import {
  useGapRecompute,
  type GapReviewAnnouncement,
  type GapReviewSettled,
} from './useGapReview.recompute';

export {
  RECOMPUTE_COALESCE_MS,
  type GapReviewAnnouncement,
  type GapReviewDelta,
} from './useGapReview.recompute';

export type GapReviewStatus = 'loading' | 'error' | 'ready';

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
  settled: GapReviewSettled;
  announcement: GapReviewAnnouncement | null;
}

type ReviewResult = Awaited<
  ReturnType<typeof intelligenceDirectClient.gapReview>
>;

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

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * `loadPage(target, focusIds?)` loads `target`, stepping back to the last page
 * when it emptied out. It resolves null when a newer load superseded it or the
 * hook unmounted, and throws on failure.
 */
function useLatestPageLoader() {
  const requestSeq = useRef(0);
  // Invalidate in-flight requests on unmount.
  useEffect(
    () => () => {
      requestSeq.current += 1;
    },
    []
  );

  return useCallback(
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
}

/**
 * The shown page and its loads. `load` shows the result, or the error
 * (blocking only before the first successful load).
 */
function useGapReviewPages(
  initialPage: number,
  onPageChange: UseGapReviewOptions['onPageChange']
) {
  const [items, setItems] = useState<GapReviewItemView[]>([]);
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(0);
  const [totalContacts, setTotalContacts] = useState(0);
  const [status, setStatus] = useState<GapReviewStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPage = useLatestPageLoader();
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const loaded = useRef(false);
  // The page the newest load asked for: a recompute reloads it, so it never
  // undoes a page change still in flight.
  const targetPage = useRef(initialPage);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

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

  return {
    view: {
      items,
      page,
      pageSize,
      totalContacts,
      status,
      error,
      pageError,
      busy,
    },
    itemsRef,
    targetPage,
    setBusy,
    applyPage,
    loadPage,
    load,
  };
}

export function useGapReview({
  initialPage = 1,
  onPageChange,
}: UseGapReviewOptions = {}): UseGapReviewResult {
  const { view, itemsRef, targetPage, setBusy, applyPage, loadPage, load } =
    useGapReviewPages(initialPage, onPageChange);
  const recompute = useGapRecompute({
    loadPage,
    applyPage,
    targetPage,
    itemsRef,
    setBusy,
  });

  useEffect(() => {
    void load(initialPage);
    // Seeded once; later page changes go through goToPage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const refetch = useCallback(() => {
    void load(targetPage.current);
  }, [load, targetPage]);

  const goToPage = useCallback(
    (target: number) => {
      void load(Math.max(1, target));
    },
    [load]
  );

  return { ...view, refetch, goToPage, ...recompute };
}
