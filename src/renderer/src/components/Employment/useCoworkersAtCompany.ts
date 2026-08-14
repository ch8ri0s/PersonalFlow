// SPDX-License-Identifier: EUPL-1.2
/**
 * "Who else works at this contact's company today?" — backs CoworkersCard.
 * Reuses the Story 56.2 `contactsAtCompany` point-in-time query (already
 * built for career-history lookups) with today's date, which its interval-
 * overlap semantics resolve to "currently active `works_at` relations".
 */
import { useEffect, useState } from 'react';
import type { ContactAtCompanyView } from '../../types/kg-api-core';
import { relationDirectClient } from '../../ipc/clients';

export interface UseCoworkersAtCompanyResult {
  coworkers: ContactAtCompanyView[];
  loading: boolean;
  error: string | null;
}

/** Today as YYYY-MM-DD, matching the backend's isoDateSchema. */
function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Fetches contacts currently `works_at` `companyId`, excluding `excludeContactId` itself. */
export function useCoworkersAtCompany(
  companyId: string | null | undefined,
  excludeContactId: string
): UseCoworkersAtCompanyResult {
  const [coworkers, setCoworkers] = useState<ContactAtCompanyView[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) {
      setCoworkers([]);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    relationDirectClient
      .contactsAtCompany({ companyId, date: todayIsoDate() })
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setCoworkers(
            (res.data ?? []).filter((c) => c.contactId !== excludeContactId)
          );
        } else {
          setError(res.error ?? 'Failed to load coworkers');
          setCoworkers([]);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Failed to load coworkers');
        setCoworkers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [companyId, excludeContactId]);

  return { coworkers, loading, error };
}
