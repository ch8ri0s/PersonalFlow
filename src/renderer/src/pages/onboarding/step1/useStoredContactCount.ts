// SPDX-License-Identifier: EUPL-1.2
/**
 * The number of stored contacts, for step 1's footer (Story 93.3).
 *
 * `null` while the first read is pending (the footer holds its forward control
 * back so Skip never flashes into Continue). A failed first read resolves to
 * 0, so the footer shows Skip; a failed refetch after a good read keeps the
 * last known count; a read that never settles fails after 5 s. Refetches on
 * `kg:change` (AD-16/AD-28) through `useGraphChangeRefresh`, never by
 * polling. Only the latest read lands.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { entityDirectClient } from '../../../ipc/clients';
import { useGraphChangeRefresh } from '../../../hooks/domain/useGraphChangeRefresh';
import { logger } from '../../../utils/logger';

/** A read that has not settled by then counts as failed (so step 1 shows Skip). */
export const CONTACT_COUNT_READ_TIMEOUT_MS = 5000;

/**
 * Reads the stored contact count; `null` when the read failed or did not
 * settle within `CONTACT_COUNT_READ_TIMEOUT_MS`.
 */
export async function readStoredContactCount(): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      logger.warn('Onboarding: stored contact count read timed out', {});
      resolve(null);
    }, CONTACT_COUNT_READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([readOnce(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readOnce(): Promise<number | null> {
  try {
    // `limit: 1`, not 0: the handler turns a falsy limit into 5000.
    const result = await entityDirectClient.getByType({
      type: 'Contact',
      lightweight: true,
      limit: 1,
    });
    const total = result.success ? result.data?.total : undefined;
    if (typeof total === 'number' && Number.isFinite(total) && total >= 0) {
      return total;
    }
    logger.warn('Onboarding: stored contact count read failed', {
      error: result.success ? 'missing total' : result.error,
    });
    return null;
  } catch (error) {
    logger.warn('Onboarding: stored contact count read failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export function useStoredContactCount(): number | null {
  const [count, setCount] = useState<number | null>(null);
  const latestRead = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(() => {
    const readId = ++latestRead.current;
    return readStoredContactCount().then((next) => {
      if (!mounted.current || readId !== latestRead.current) return;
      // A failed read never takes the count back to pending: a failed first
      // read shows Skip (0); a failed refetch keeps the last known count.
      setCount((previous) => next ?? previous ?? 0);
    });
  }, []);

  const trackLoad = useGraphChangeRefresh(true, () => {
    trackLoad(load());
  });

  useEffect(() => {
    mounted.current = true;
    trackLoad(load());
    return () => {
      mounted.current = false;
    };
  }, [load, trackLoad]);

  return count;
}
