// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useRef } from 'react';
import { logger } from '../../utils/logger';

function deferredAction(action: () => void, delay: number = 100): () => void {
  const timer = setTimeout(() => {
    try {
      action();
    } catch (error) {
      logger.error('Deferred action failed:', { error });
    }
  }, delay);
  return () => clearTimeout(timer);
}

function deferredAsyncAction(
  action: () => Promise<void>,
  delay: number = 200
): () => void {
  const timer = setTimeout(async () => {
    try {
      await action();
    } catch (error) {
      logger.error('Deferred async action failed:', { error });
    }
  }, delay);
  return () => clearTimeout(timer);
}

/**
 * Module-level and therefore referentially stable. Callers put these in effect
 * dependency arrays (App's language init does); returning fresh closures on
 * every render re-ran those effects on every render, which — once App also
 * subscribed to i18n — became a languageChanged → re-render → changeLanguage
 * loop that kept remounting the settings page.
 */
const DEFERRED_ACTIONS = { deferredAction, deferredAsyncAction };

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

  return DEFERRED_ACTIONS;
}
