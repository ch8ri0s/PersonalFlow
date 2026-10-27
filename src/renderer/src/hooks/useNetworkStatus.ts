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
import { appClient, appEvents } from '../ipc/clients';
import { useIPCEvent } from '../ipc/hooks/useIPCEvent';

export interface UseNetworkStatusReturn {
  isOnline: boolean;
  isLoading: boolean;
}

export interface UseNetworkStatusOptions {
  /**
   * Show the "sync resuming" toast when the connection returns (default
   * true). A second consumer (the contact-detail LinkedIn column, Story 87.5)
   * passes `false` so a reconnect toasts once, from `OfflineIndicator`.
   */
  notifyOnReconnect?: boolean;
}

export function useNetworkStatus(
  options: UseNetworkStatusOptions = {}
): UseNetworkStatusReturn {
  const { notifyOnReconnect = true } = options;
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

  useIPCEvent(appEvents, 'app:networkStatusChanged', (data) => {
    if (data) {
      const newStatus = data.is_online;
      const wasOffline = wasOfflineRef.current;

      setIsOnline(newStatus);
      wasOfflineRef.current = !newStatus;

      // Show toast when coming back online after being offline (AC #3)
      if (notifyOnReconnect && newStatus && wasOffline) {
        toast.success(tOffline('syncResuming'), {
          duration: 3000,
        });
      }
    }
  });

  return { isOnline, isLoading };
}
