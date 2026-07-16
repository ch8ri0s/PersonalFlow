// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useRef } from 'react';
import { logger } from '../../utils/logger';

const POLL_INTERVAL_MS = 15000;

export interface UseLinkedInExtensionConnectedReturn {
  /** True when the Chrome extension has contacted the local server recently. */
  isExtensionConnected: boolean;
}

/**
 * Continuously reports whether the LinkedIn Chrome extension is installed and
 * actively talking to PersonalFLOW's local server.
 *
 * Unlike {@link useLinkedInExtensionStatus} — a one-shot "is the server
 * reachable" probe used by onboarding that stops on first success — this keeps
 * polling so the Settings badge reflects live state: it flips on within about a
 * poll of the extension's next heartbeat after install, and back off if the
 * extension is removed or disabled. The signal comes from `linkedin:healthCheck`
 * (`data.extensionConnected`), which the main process derives from real
 * extension traffic — not from the always-true server self-ping.
 */
export function useLinkedInExtensionConnected(): UseLinkedInExtensionConnectedReturn {
  const [isExtensionConnected, setIsExtensionConnected] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    const check = async (): Promise<void> => {
      try {
        const result = await globalThis.kg?.invoke?.(
          'linkedin:healthCheck',
          {}
        );
        if (!mountedRef.current) return;
        setIsExtensionConnected(
          Boolean(result?.success && result.data?.extensionConnected)
        );
      } catch (error) {
        if (!mountedRef.current) return;
        setIsExtensionConnected(false);
        logger.debug('LinkedIn extension health check failed:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };

    check().catch(() => {
      /* handled inside check */
    });
    const interval = setInterval(() => {
      check().catch(() => {
        /* handled inside check */
      });
    }, POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      clearInterval(interval);
    };
  }, []);

  return { isExtensionConnected };
}
