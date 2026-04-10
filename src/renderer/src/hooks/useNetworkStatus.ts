// SPDX-License-Identifier: EUPL-1.2
/**
 * useNetworkStatus hook
 * Tracks network connectivity via IPC events from the main process.
 *
 * Story 6-8: Offline Operation
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useToast } from './app/useToast';
import { useTranslation } from './app/useTranslation';
import { appClient } from '../ipc/clients';

export interface UseNetworkStatusReturn {
  isOnline: boolean;
  isLoading: boolean;
}

export function useNetworkStatus(): UseNetworkStatusReturn {
  const [isOnline, setIsOnline] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const { tOffline } = useTranslation();
  const toast = useToast();
  const wasOfflineRef = useRef(false);

  const fetchStatus = useCallback(async () => {
    try {
      const result = await appClient.getNetworkStatus();
      if (result?.success && result.data) {
        setIsOnline((result.data as any).isOnline);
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
          const newStatus = data.is_online;
          const wasOffline = wasOfflineRef.current;

          setIsOnline(newStatus);
          wasOfflineRef.current = !newStatus;

          // Show toast when coming back online after being offline (AC #3)
          if (newStatus && wasOffline) {
            toast.success(tOffline('syncResuming'), {
              duration: 3000,
            });
          }
        }
      }
    );

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [tOffline, toast]);

  return { isOnline, isLoading };
}
