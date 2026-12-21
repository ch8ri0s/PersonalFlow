// SPDX-License-Identifier: EUPL-1.2
/**
 * useGapReviewCount (Story 49.5) — how many contacts the "What to Fix" list
 * holds, for the Dashboard tile that deep-links to it. Reads `totalContacts`
 * from a one-item page of the same `gapReview` call the list makes, so the
 * tile and the list cannot disagree. A failure reports `error`, never 0.
 */
import { useEffect, useState } from 'react';
import { intelligenceDirectClient } from '../../ipc/clients';

export interface UseGapReviewCountResult {
  count: number | null;
  loading: boolean;
  error: string | null;
}

export function useGapReviewCount(): UseGapReviewCountResult {
  const [state, setState] = useState<UseGapReviewCountResult>({
    count: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      let next: UseGapReviewCountResult;
      try {
        const result = await intelligenceDirectClient.gapReview({
          page: 1,
          pageSize: 1,
        });
        next =
          result.success && typeof result.data?.totalContacts === 'number'
            ? { count: result.data.totalContacts, loading: false, error: null }
            : {
                count: null,
                loading: false,
                error: result.error ?? 'gap review failed',
              };
      } catch (err) {
        next = {
          count: null,
          loading: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
      if (active) setState(next);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return state;
}
