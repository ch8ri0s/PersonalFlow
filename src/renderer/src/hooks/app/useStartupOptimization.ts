// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useRef } from 'react';
import { logger } from '../../utils/logger';

/**
 * Hook to optimize application startup by deferring non-critical operations
 */
export function useStartupOptimization() {
  const startupTime = useRef<number>(Date.now());
  const hasLogged = useRef<boolean>(false);

  useEffect(() => {
    // Defer non-critical startup logging to avoid blocking render
    const timer = setTimeout(() => {
      if (!hasLogged.current) {
        const loadTime = Date.now() - startupTime.current;
        logger.info(`✅ Frontend startup completed in ${loadTime}ms`);
        hasLogged.current = true;
      }
    }, 300);

    return () => clearTimeout(timer);
  }, []);

  // Return utility functions for deferred operations
  return {
    deferredAction: (action: () => void, delay: number = 100) => {
      const timer = setTimeout(() => {
        try {
          action();
        } catch (error) {
          logger.error('Deferred action failed:', { error });
        }
      }, delay);
      return () => clearTimeout(timer);
    },

    deferredAsyncAction: (action: () => Promise<void>, delay: number = 200) => {
      const timer = setTimeout(async () => {
        try {
          await action();
        } catch (error) {
          logger.error('Deferred async action failed:', { error });
        }
      }, delay);
      return () => clearTimeout(timer);
    },
  };
}
