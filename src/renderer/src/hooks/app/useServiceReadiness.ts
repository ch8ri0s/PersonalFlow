/**
 * Service Readiness Hook
 * 
 * Handles checking if services are ready and provides a way to wait for them
 * to prevent race conditions when calling API methods.
 */

import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';

interface ServiceReadinessState {
  ready: boolean;
  availableServices: string[];
  totalServices: number;
  loading: boolean;
  error: string | null;
}

export function useServiceReadiness() {
  const [state, setState] = useState<ServiceReadinessState>({
    ready: false,
    availableServices: [],
    totalServices: 0,
    loading: true,
    error: null,
  });

  const checkServicesReady = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, loading: true, error: null }));
      
      const result = await window.api.isServicesReady();
      
      // Handle ServiceResult wrapper - extract data from the result
      const statusData = result.success ? result.data : result;
      
      setState({
        ready: statusData.ready,
        availableServices: statusData.availableServices || [],
        totalServices: statusData.totalServices || 0,
        loading: false,
        error: null,
      });

      if (statusData.ready) {
        logger.info('Services are ready', {
          available: statusData.availableServices?.length || 0,
          total: statusData.totalServices || 0,
        });
      } else {
        logger.warn('Services not ready yet', {
          available: statusData.availableServices?.length || 0,
          total: statusData.totalServices || 0,
        });
      }
    } catch (error) {
      logger.error('Failed to check service readiness:', error as any);
      setState(prev => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  }, []);

  const waitForServices = useCallback(async (timeoutMs: number = 30000): Promise<boolean> => {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeoutMs) {
      await checkServicesReady();
      
      // Get fresh status instead of using stale state
      const result = await window.api.isServicesReady();
      const statusData = result.success ? result.data : result;
      
      if (statusData.ready) {
        return true;
      }
      
      // Wait a bit before checking again
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    logger.error('Timeout waiting for services to be ready');
    return false;
  }, [checkServicesReady]);

  // Listen for services-ready event
  useEffect(() => {
    const handleServicesReady = () => {
      logger.info('Received services-ready event');
      checkServicesReady();
    };

    // Check immediately
    checkServicesReady();

    // Listen for the services-ready event
    const unsubscribe = window.api.on('services-ready', handleServicesReady);

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [checkServicesReady]);

  return {
    ...state,
    checkServicesReady,
    waitForServices,
  };
}

/**
 * Hook that provides a safe way to call API methods that require services to be ready
 */
export function useSafeApiCall() {
  const { ready, waitForServices } = useServiceReadiness();

  const safeCall = useCallback(async <T>(
    apiCall: () => Promise<T>,
    timeoutMs: number = 10000,
    requireAllServices: boolean = false
  ): Promise<T> => {
    // For settings and other basic operations, don't wait for ALL services
    // Just check if core services are ready
    if (!requireAllServices) {
      const result = await window.api.isServicesReady();
      const statusData = result.success ? result.data : result;
      
      // Check if core services are ready
      if (statusData.coreServicesReady) {
        logger.debug('Core services ready, proceeding', { 
          available: statusData.availableServices?.length || 0, 
          unavailable: statusData.unavailableServices?.length || 0,
          total: statusData.totalServices 
        });
        return apiCall();
      } else {
        logger.warn('Core services not ready yet', {
          available: statusData.availableServices || [],
          unavailable: statusData.unavailableServices || []
        });
      }
    }
    
    if (!ready) {
      logger.info('Services not ready, waiting...', { requireAll: requireAllServices });
      const servicesReady = await waitForServices(timeoutMs);
      if (!servicesReady) {
        throw new Error('Services not ready within timeout');
      }
    }
    
    return apiCall();
  }, [ready, waitForServices]);

  return {
    safeCall,
    servicesReady: ready,
  };
}
