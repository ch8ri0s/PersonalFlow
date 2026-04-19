// SPDX-License-Identifier: EUPL-1.2
/**
 * Optimized Service Readiness Hook
 *
 * Non-blocking implementation that doesn't delay initial render
 * while still ensuring service availability before API calls
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { logger } from '../../utils/logger';
import { appEvents } from '../../ipc/clients';

interface ServiceReadinessStatus {
  ready: boolean;
  coreServicesReady: boolean;
  availableServices: string[];
  unavailableServices: string[];
  totalServices: number;
}

function unwrapServiceResult(result: any): ServiceReadinessStatus {
  if (result?.success && result.data) {
    return result.data as ServiceReadinessStatus;
  }
  return result as ServiceReadinessStatus;
}

interface ServiceReadinessState {
  ready: boolean;
  availableServices: string[];
  totalServices: number;
  loading: boolean;
  error: string | null;
}

/**
 * Performance metrics for monitoring
 */
const performanceMetrics = {
  markServiceCheck: (phase: 'start' | 'end') => {
    if (typeof performance !== 'undefined') {
      performance.mark(`service-check-${phase}`);
    }
  },
  measureServiceCheck: () => {
    if (typeof performance !== 'undefined') {
      try {
        performance.measure(
          'service-check',
          'service-check-start',
          'service-check-end'
        );
        const measure = performance.getEntriesByName('service-check')[0];
        if (measure) {
          logger.debug(
            `Service readiness check took ${Math.round(measure.duration)}ms`
          );
        }
      } catch {
        // Ignore measurement errors
      }
    }
  },
};

/**
 * Helper to create state from service status data
 */
function createStateFromStatus(
  statusData: ServiceReadinessStatus
): ServiceReadinessState {
  return {
    ready: statusData.ready || false,
    availableServices: statusData.availableServices || [],
    totalServices: statusData.totalServices || 0,
    loading: false,
    error: null,
  };
}

/**
 * Helper to log service status
 */
function logServiceStatus(
  statusData: ServiceReadinessStatus,
  isInitialCheck: boolean
): void {
  if (statusData.ready) {
    if (isInitialCheck) {
      logger.info('Services ready on initial check', {
        available: statusData.availableServices?.length || 0,
        total: statusData.totalServices || 0,
      });
    }
  } else {
    logger.warn('Services not ready', {
      available: statusData.availableServices?.length || 0,
      unavailable: statusData.unavailableServices || [],
      total: statusData.totalServices || 0,
    });
  }
}

export function useServiceReadiness() {
  // Start with pessimistic state - wait for backend confirmation
  // This prevents IPC errors during startup when handlers aren't registered yet
  const [state, setState] = useState<ServiceReadinessState>({
    ready: false, // Wait for backend confirmation to prevent IPC errors
    availableServices: [],
    totalServices: 0,
    loading: true, // Show loading until we confirm services are ready
    error: null,
  });

  // Track if we've done the initial check
  const hasCheckedRef = useRef(false);
  const checkInProgressRef = useRef(false);

  const checkServicesReady = useCallback(async () => {
    // Prevent concurrent checks
    if (checkInProgressRef.current) {
      logger.debug('Service check already in progress, skipping');
      return;
    }

    try {
      checkInProgressRef.current = true;
      performanceMetrics.markServiceCheck('start');

      // Only show loading state if this is not the first check
      if (hasCheckedRef.current) {
        setState((prev) => ({ ...prev, loading: true, error: null }));
      }

      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.isServicesReady();
      const statusData = unwrapServiceResult(result);

      setState(createStateFromStatus(statusData));
      performanceMetrics.markServiceCheck('end');
      performanceMetrics.measureServiceCheck();
      logServiceStatus(statusData, !hasCheckedRef.current);

      hasCheckedRef.current = true;
    } catch (error) {
      // Don't log as error during initial startup - IPC handlers may not be registered yet
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const isIpcNotRegistered =
        errorMessage.includes('No handler registered') ||
        errorMessage.includes('Error invoking remote method');

      if (isIpcNotRegistered && !hasCheckedRef.current) {
        // During startup, IPC handlers aren't registered yet - retry silently
        logger.debug(
          'Services not ready yet (IPC handlers initializing), will retry...'
        );
      } else {
        logger.error('Failed to check service readiness:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }

      setState((prev) => ({
        ...prev,
        loading: false,
        error: isIpcNotRegistered ? null : errorMessage, // Don't show IPC errors as user-facing errors
        // On IPC error, don't assume ready - wait for services-ready event
        ready: false,
      }));
    } finally {
      checkInProgressRef.current = false;
    }
  }, []);

  // OPTIMIZATION: Non-blocking wait with exponential backoff
  const waitForServices = useCallback(
    async (
      timeoutMs: number = 30000,
      options?: { blocking?: boolean }
    ): Promise<boolean> => {
      const startTime = Date.now();
      let backoffMs = 100; // Start with fast polling
      const maxBackoffMs = 2000; // Cap at 2 seconds

      logger.debug('Waiting for services', {
        timeoutMs,
        blocking: options?.blocking,
      });

      while (Date.now() - startTime < timeoutMs) {
        // Check current status
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const result = await window.kg.isServicesReady();
        const statusData = unwrapServiceResult(result);

        if (statusData?.ready) {
          logger.debug(`Services ready after ${Date.now() - startTime}ms`);
          return true;
        }

        // Non-blocking mode: return immediately if services aren't ready
        if (!options?.blocking && Date.now() - startTime > 1000) {
          logger.debug(
            'Non-blocking wait exceeded soft timeout, continuing anyway'
          );
          return false;
        }

        // Exponential backoff for polling
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
        backoffMs = Math.min(backoffMs * 1.5, maxBackoffMs);
      }

      logger.warn(`Services not ready after ${timeoutMs}ms timeout`);
      return false;
    },
    []
  );

  // Listen for services-ready event and poll until ready
  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryCount = 0;
    const maxRetries = 10;
    let isMounted = true;

    const handleServicesReady = () => {
      logger.info('Received services-ready event');
      checkServicesReady();
    };

    // Retry check with exponential backoff until services are ready
    const checkWithRetry = async () => {
      if (!isMounted) return;

      try {
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const result = await window.kg.isServicesReady();
        if (result?.success && result.data?.ready) {
          // Services are ready, update state
          setState(createStateFromStatus(result.data));
          hasCheckedRef.current = true;
          logger.info('Services ready on check', {
            attempt: retryCount + 1,
            available: result.data.availableServices?.length || 0,
          });
          return;
        }
      } catch (error) {
        // IPC handlers may not be registered yet - this is expected during startup
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        const isIpcError =
          errorMessage.includes('No handler registered') ||
          errorMessage.includes('Error invoking remote method');

        if (isIpcError) {
          logger.debug(
            `Service check attempt ${retryCount + 1}: IPC handlers not ready yet`
          );
        } else {
          logger.warn(`Service check attempt ${retryCount + 1} failed:`, {
            error: errorMessage,
          });
        }
      }

      // Schedule retry with exponential backoff
      if (isMounted && retryCount < maxRetries) {
        retryCount++;
        const delay = Math.min(100 * Math.pow(1.5, retryCount), 3000); // Start at 150ms, max 3s
        retryTimer = setTimeout(checkWithRetry, delay);
      }
    };

    // Start initial check immediately
    checkWithRetry();

    // Also listen for the services-ready event as a backup
    const unsubscribe = appEvents.on('services-ready', handleServicesReady);

    return () => {
      isMounted = false;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      unsubscribe();
    };
  }, [checkServicesReady]);

  return {
    ...state,
    checkServicesReady,
    waitForServices,
  };
}

/**
 * Helper to check core services and execute or warn
 */
async function checkCoreServicesAndExecute<T>(
  apiCall: () => Promise<T>,
  blocking: boolean,
  hasWarnedRef: { current: boolean }
): Promise<T | null> {
  // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
  const result = await window.kg.isServicesReady();
  const statusData = unwrapServiceResult(result);

  if (statusData?.coreServicesReady) {
    return apiCall();
  }

  if (!blocking) {
    if (!hasWarnedRef.current) {
      logger.warn(
        'Core services not ready, attempting call anyway (non-blocking mode)'
      );
      hasWarnedRef.current = true;
    }
    return apiCall();
  }

  return null;
}

/**
 * Helper to wait for services in blocking mode
 */
async function waitForServicesBlocking(
  waitForServices: (
    timeout: number,
    options?: { blocking?: boolean }
  ) => Promise<boolean>,
  timeoutMs: number,
  requireAllServices: boolean
): Promise<void> {
  logger.info('Services not ready, waiting (blocking mode)...', {
    requireAll: requireAllServices,
  });
  const servicesReady = await waitForServices(timeoutMs, { blocking: true });
  if (!servicesReady) {
    throw new Error('Services not ready within timeout');
  }
}

/**
 * Helper to log warning in non-blocking mode
 */
function logNonBlockingWarning(hasWarnedRef: { current: boolean }): void {
  if (!hasWarnedRef.current) {
    logger.warn('Services not ready, proceeding anyway (non-blocking mode)');
    hasWarnedRef.current = true;
  }
}

/**
 * Optimized hook for safe API calls with non-blocking behavior
 */
export function useSafeApiCall() {
  const { ready, waitForServices } = useServiceReadiness();
  const hasWarnedRef = useRef(false);

  const safeCall = useCallback(
    async <T>(
      apiCall: () => Promise<T>,
      options?: {
        timeoutMs?: number;
        requireAllServices?: boolean;
        blocking?: boolean;
      }
    ): Promise<T> => {
      const {
        timeoutMs = 10000,
        requireAllServices = false,
        blocking = false,
      } = options || {};

      // For non-critical operations, check core services only
      if (!requireAllServices) {
        const result = await checkCoreServicesAndExecute(
          apiCall,
          blocking,
          hasWarnedRef
        );
        if (result !== null) {
          return result;
        }
      }

      // If services aren't ready and we need to wait
      if (!ready) {
        if (blocking) {
          await waitForServicesBlocking(
            waitForServices,
            timeoutMs,
            requireAllServices
          );
        } else {
          logNonBlockingWarning(hasWarnedRef);
        }
      }

      return apiCall();
    },
    [ready, waitForServices]
  );

  return {
    safeCall,
    servicesReady: ready,
  };
}

/**
 * Helper to handle service waiting with timeout
 */
function handleServiceWait(
  setIsWaiting: (value: boolean) => void,
  setWaitError: (value: string | null) => void,
  waitForServices: (
    timeout: number,
    options?: { blocking?: boolean }
  ) => Promise<boolean>,
  timeout: number
): void {
  setIsWaiting(true);

  waitForServices(timeout, { blocking: false })
    .then((success) => {
      if (!success) {
        setWaitError('Required services are not available');
      }
    })
    .catch((err) => {
      setWaitError(err.message);
    })
    .finally(() => {
      setIsWaiting(false);
    });
}

/**
 * Hook for components that absolutely require services to be ready
 * Use sparingly - most components should use non-blocking patterns
 */
export function useRequireServices(options?: {
  timeout?: number;
  services?: string[];
}) {
  const { ready, error, waitForServices } = useServiceReadiness();
  const [isWaiting, setIsWaiting] = useState(false);
  const [waitError, setWaitError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready && !isWaiting && !error) {
      handleServiceWait(
        setIsWaiting,
        setWaitError,
        waitForServices,
        options?.timeout || 5000
      );
    }
  }, [ready, isWaiting, error, waitForServices, options?.timeout]);

  return {
    ready: ready && !isWaiting,
    error: error || waitError,
    isWaiting,
  };
}
