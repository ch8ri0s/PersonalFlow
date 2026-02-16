/**
 * useNetworkStatus hook
 * Tracks network connectivity via IPC events from the main process.
 *
 * Story 6-8: Offline Operation
 */

import { useState, useEffect, useCallback } from 'react';

export interface UseNetworkStatusReturn {
  isOnline: boolean;
  isLoading: boolean;
}

export function useNetworkStatus(): UseNetworkStatusReturn {
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const result = await window.kg.invoke('app:getNetworkStatus');
      if (result?.success && result.data) {
        setIsOnline(result.data.is_online);
      }
    } catch {
      // If IPC fails, assume online (local app)
      setIsOnline(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const unsubscribe = window.kg.on(
      'app:networkStatusChanged',
      (data?: { is_online: boolean }) => {
        if (data) {
          setIsOnline(data.is_online);
        }
      }
    );

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, []);

  return { isOnline, isLoading };
}
