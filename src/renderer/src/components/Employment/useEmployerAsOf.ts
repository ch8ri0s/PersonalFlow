// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.2 (AC5) — on-demand "who did this contact work for on <date>?" lookup.
 * Backs the point-in-time affordance in EmploymentHistoryCard. Calls the
 * `kg:relation:employerAsOf` channel via the preload (camelCase in/out).
 */
import { useCallback, useState } from 'react';
import type { EmploymentAsOfView } from '../../types/kg-api-core';
import { relationDirectClient } from '../../ipc/clients';

export interface UseEmployerAsOfResult {
  /** Result of the last lookup, or null before any lookup / after reset. */
  data: EmploymentAsOfView[] | null;
  loading: boolean;
  error: string | null;
  /** The date the current `data` corresponds to (empty before any lookup). */
  asOfDate: string;
  lookup: (date: string) => Promise<void>;
  reset: () => void;
}

export function useEmployerAsOf(contactId: string): UseEmployerAsOfResult {
  const [data, setData] = useState<EmploymentAsOfView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asOfDate, setAsOfDate] = useState('');

  const lookup = useCallback(
    async (date: string) => {
      if (!date) {
        setData(null);
        setError(null);
        setAsOfDate('');
        return;
      }
      setLoading(true);
      setError(null);
      setAsOfDate(date);
      try {
        const res = await relationDirectClient.employerAsOf({
          contactId,
          date,
        });
        if (res.success) {
          setData(res.data ?? []);
        } else {
          setError(res.error ?? 'Lookup failed');
          setData(null);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Lookup failed');
        setData(null);
      } finally {
        setLoading(false);
      }
    },
    [contactId]
  );

  const reset = useCallback(() => {
    setData(null);
    setError(null);
    setAsOfDate('');
  }, []);

  return { data, loading, error, asOfDate, lookup, reset };
}
