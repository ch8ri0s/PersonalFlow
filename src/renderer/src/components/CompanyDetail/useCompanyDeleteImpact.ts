// SPDX-License-Identifier: EUPL-1.2

import { useEffect, useState } from 'react';
import { entityDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/** What deleting the company(ies) will remove, as the backend counts it. */
export type CompanyDeleteImpact =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; relationCount: number };

const LOADING: CompanyDeleteImpact = { status: 'loading' };
const UNAVAILABLE: CompanyDeleteImpact = { status: 'unavailable' };

/**
 * Relations removed by deleting `companyIds`, summed from the cascade-impact
 * query (`kg:entity:getCascadeImpact`) — the same figure the delete applies,
 * current AND former employees alike. Fetches while `enabled`; if any lookup
 * fails the impact is `unavailable`, never a falsely reassuring zero.
 */
export function useCompanyDeleteImpact(
  companyIds: string[],
  enabled: boolean
): CompanyDeleteImpact {
  const [impact, setImpact] = useState<CompanyDeleteImpact>(LOADING);
  const key = companyIds.join('|');

  useEffect(() => {
    if (!enabled || key === '') return;
    let cancelled = false;
    setImpact(LOADING);

    const ids = key.split('|');
    void (async () => {
      try {
        let relationCount = 0;
        for (const id of ids) {
          const result = await entityDirectClient.getCascadeImpact({ id });
          const count = (result?.data as { relationCount?: number } | undefined)
            ?.relationCount;
          if (!result?.success || typeof count !== 'number') {
            if (!cancelled) setImpact(UNAVAILABLE);
            return;
          }
          relationCount += count;
        }
        if (!cancelled) setImpact({ status: 'ready', relationCount });
      } catch (error) {
        logger.error('Failed to load company delete impact', { error });
        if (!cancelled) setImpact(UNAVAILABLE);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [key, enabled]);

  return impact;
}
