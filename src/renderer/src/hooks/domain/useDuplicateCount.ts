// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback, useRef } from 'react';
import { logger } from '../../utils/logger';
import { useServiceReadiness } from '../app/useServiceReadiness';
import { duplicateDirectClient } from '../../ipc/clients';
import { useDuplicateQueueChangeRefresh } from './useDuplicateQueueChangeRefresh';

interface UseDuplicateCountReturn {
  count: number;
  isLoading: boolean;
  refresh: () => Promise<void>;
}

export const useDuplicateCount = (): UseDuplicateCountReturn => {
  const [count, setCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const { ready } = useServiceReadiness();
  // Only the first load shows the loading state; later refetches keep the
  // current count on screen, so the rail badge does not blink (DW-338).
  const loadedRef = useRef(false);

  const fetchCount = useCallback(async () => {
    if (!ready) return;
    if (!loadedRef.current) setIsLoading(true);
    try {
      const response: any = await duplicateDirectClient.getGroups({
        filters: { status: 'pending' },
        pagination: { limit: 1, offset: 0 },
        include_members: false,
      });

      if (response.success && response.data) {
        setCount(response.data.total_count || 0);
      } else {
        setCount(0);
      }
    } catch (err) {
      logger.error('Error fetching duplicate count:', { error: err });
      setCount(0);
    } finally {
      loadedRef.current = true;
      setIsLoading(false);
    }
  }, [ready]);

  useEffect(() => {
    fetchCount();
  }, [fetchCount]);

  // A group queued in the background updates the badge (DW-338).
  useDuplicateQueueChangeRefresh(fetchCount);

  return { count, isLoading, refresh: fetchCount };
};
