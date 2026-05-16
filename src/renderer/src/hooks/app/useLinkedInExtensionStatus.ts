// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useRef, useEffect } from 'react';

const POLL_INTERVAL_MS = 2000;
const TIMEOUT_MS = 30000;

export interface UseLinkedInExtensionStatusReturn {
  isServerReady: boolean;
  isPolling: boolean;
  error: string | null;
  port: number;
  startPolling: () => void;
  stopPolling: () => void;
}

/**
 * Hook to poll the LinkedIn API server health endpoint via IPC.
 * Uses main-process IPC handler instead of direct fetch() because
 * Electron's sandboxed renderer cannot reach http://127.0.0.1.
 */
export function useLinkedInExtensionStatus(): UseLinkedInExtensionStatusReturn {
  const [isServerReady, setIsServerReady] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [port, setPort] = useState(0);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const isServerReadyRef = useRef(false);
  const isStartingRef = useRef(false);

  const cleanup = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopPolling = useCallback(() => {
    cleanup();
    isStartingRef.current = false;
    if (mountedRef.current) {
      setIsPolling(false);
    }
  }, [cleanup]);

  const startPolling = useCallback(async () => {
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    cleanup();
    setError(null);
    setIsServerReady(false);
    isServerReadyRef.current = false;
    setIsPolling(true);

    // Get the port first to store it
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const portResult = await window.kg.invoke('linkedin:getApiPort', {});
      if (!mountedRef.current) return;

      if (portResult?.success && portResult.data?.port) {
        setPort(portResult.data.port);
      }
    } catch {
      // Non-critical — port display is informational
    }

    // Start polling via IPC health check
    intervalRef.current = setInterval(async () => {
      if (!mountedRef.current) {
        cleanup();
        return;
      }

      try {
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const result = await window.kg.invoke('linkedin:healthCheck', {});
        if (
          result?.success &&
          result.data?.status === 'ok' &&
          mountedRef.current
        ) {
          setIsServerReady(true);
          isServerReadyRef.current = true;
          setIsPolling(false);
          cleanup();
        }
      } catch {
        // Expected while extension isn't connected — keep polling
      }
    }, POLL_INTERVAL_MS);

    // Set timeout to stop polling after 30s
    timeoutRef.current = setTimeout(() => {
      if (mountedRef.current && !isServerReadyRef.current) {
        setError('onboarding.linkedin.connect.timeout');
        stopPolling();
      }
    }, TIMEOUT_MS);

    isStartingRef.current = false;
  }, [cleanup, stopPolling]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanup();
    };
  }, [cleanup]);

  return {
    isServerReady,
    isPolling,
    error,
    port,
    startPolling,
    stopPolling,
  };
}
