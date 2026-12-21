// SPDX-License-Identifier: EUPL-1.2
/**
 * useLocalAIStatus — the renderer's read of the one local AI status
 * (Story 91.4, built on 91.2's `ai:getLocalAIStatus` and
 * `ai:localAIStatusChanged`).
 *
 * Subscribes to changes first, then reads once, so a change broadcast while
 * the read is in flight is never lost and a late read never overwrites a
 * newer event. The main process is the only poller: this hook never polls.
 *
 * A failed or pending read leaves `status` as it was (`null` until the first
 * answer): callers render nothing for `null`, never an error.
 *
 * Story 91.9: `recheck()` asks the main process for one fresh read (a
 * one-shot: the guide owns its 3 s cadence) and `applyStatus()` takes a
 * status another call returned (e.g. "Use this model").
 */
import { useCallback, useEffect, useState } from 'react';
import { aiClient, localAIStatusEvents } from '../../ipc/clients';
import type { LocalAIStatus } from '../../ipc/events/aiEvents';
import { logger } from '../../utils/logger';

export interface UseLocalAIStatusReturn {
  /** The latest known status; `null` until the first read or event. */
  status: LocalAIStatus | null;
  /** One fresh read (`recheck: true`): the new status, or `null` if it failed. */
  recheck: () => Promise<LocalAIStatus | null>;
  /** Replace the status with one another call returned. */
  applyStatus: (status: LocalAIStatus) => void;
}

export function useLocalAIStatus(): UseLocalAIStatusReturn {
  const [status, setStatus] = useState<LocalAIStatus | null>(null);

  useEffect(() => {
    let active = true;
    let sawEvent = false;

    const unsubscribe = localAIStatusEvents.on(
      'localAIStatusChanged',
      (next) => {
        if (!active || !next) return;
        sawEvent = true;
        setStatus(next);
      }
    );

    aiClient
      .getLocalAIStatus()
      .then((result) => {
        if (!active || sawEvent) return;
        if (result.success && result.data) {
          setStatus(result.data);
        } else {
          logger.debug('[useLocalAIStatus] status read failed', {
            error: result.error,
          });
        }
      })
      .catch((error: unknown) => {
        logger.debug('[useLocalAIStatus] status read threw', {
          error: error instanceof Error ? error.message : String(error),
        });
      });

    return () => {
      active = false;
      // Test doubles of `window.kg.on` may return nothing.
      unsubscribe?.();
    };
  }, []);

  const recheck = useCallback(async (): Promise<LocalAIStatus | null> => {
    try {
      const result = await aiClient.getLocalAIStatus({ recheck: true });
      if (result.success && result.data) {
        setStatus(result.data);
        return result.data;
      }
      logger.debug('[useLocalAIStatus] recheck failed', {
        error: result.error,
      });
    } catch (error: unknown) {
      logger.debug('[useLocalAIStatus] recheck threw', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return null;
  }, []);

  const applyStatus = useCallback((next: LocalAIStatus) => setStatus(next), []);

  return { status, recheck, applyStatus };
}
