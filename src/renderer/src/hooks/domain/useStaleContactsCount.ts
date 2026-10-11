// SPDX-License-Identifier: EUPL-1.2
/**
 * useStaleContactsCount (Story 55.3 — Freshness Cockpit).
 *
 * Live count of contacts "unverified 6+ months (incl. never-verified)" via the
 * same LIVE path (`kg:entity:getByType`) and the SAME `verification_stale`
 * filter the contact list uses — so the dashboard tile count matches the
 * filtered list exactly. Reads `meta.total` (like `useRecentEntities`) with a
 * tiny page so we don't hydrate rows just to count.
 */
import { useUnifiedData } from './useUnifiedData';
import type { Contact } from '../../types/domain/contact';

export interface UseStaleContactsCountResult {
  count: number;
  loading: boolean;
  error: string | null;
}

export function useStaleContactsCount(): UseStaleContactsCountResult {
  const { meta, loading, error } = useUnifiedData<Contact[]>({
    entityType: 'contact',
    operation: 'get',
    filters: { verification_stale: true },
    // Only the total is needed; keep the page minimal.
    limit: 1,
    offset: 0,
  });

  return {
    count: meta?.total ?? 0,
    loading,
    error,
  };
}
