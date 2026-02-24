// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';

interface UseDuplicateCountReturn {
  count: number;
  isLoading: boolean;
  refresh: () => Promise<void>;
}

export const useDuplicateCount = (): UseDuplicateCountReturn => {
  const [count, setCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const fetchCount = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await window.kg.duplicate.getGroups({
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
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCount();
  }, [fetchCount]);

  return { count, isLoading, refresh: fetchCount };
};
