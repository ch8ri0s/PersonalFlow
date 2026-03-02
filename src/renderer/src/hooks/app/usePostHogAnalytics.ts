// SPDX-License-Identifier: EUPL-1.2
import { useCallback, useEffect, useState } from 'react';
import { logger } from '../../utils/logger';

interface UseAnalyticsReturn {
  trackEvent: (
    event: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  trackPageView: (
    url: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  identifyUser: (
    userId: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  setOrganizationContext: (
    organizationId: string,
    properties?: Record<string, any>
  ) => Promise<void>;
  isFeatureEnabled: (flag: string) => Promise<boolean>;
  trackBatch: (
    events: Array<{ event: string; properties?: Record<string, any> }>
  ) => Promise<void>;
  flush: () => Promise<void>;
  isReady: boolean;
  isEnabled: boolean;
  refreshStatus: () => Promise<void>;
}

export const usePostHogAnalytics = (): UseAnalyticsReturn => {
  const [isReady, setIsReady] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);

  useEffect(() => {
    // Check if analytics is available and enabled
    const checkAnalyticsStatus = async () => {
      try {
        if (window.kg?.posthogGetStatus) {
          const status = await window.kg.posthogGetStatus();

          if (status.success) {
            setIsReady(status.data.available);
            setIsEnabled(status.data.enabled);
          } else {
            setIsReady(false);
            setIsEnabled(false);
          }
        } else {
          setIsReady(false);
          setIsEnabled(false);
        }
      } catch (error) {
        logger.error('Failed to check analytics status:', error as Error);
        setIsReady(false);
        setIsEnabled(false);
      }
    };

    checkAnalyticsStatus();
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      if (window.kg?.posthogGetStatus) {
        const status = await window.kg.posthogGetStatus();
        if (status.success) {
          setIsReady(status.data.available);
          setIsEnabled(status.data.enabled);
        }
      }
    } catch (error) {
      logger.error('Failed to refresh analytics status:', error as Error);
    }
  }, []);

  const trackEvent = useCallback(
    async (event: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.kg?.posthogTrackEvent) {
        return;
      }

      try {
        const result = await window.kg.posthogTrackEvent(event, properties);

        if (!result.success) {
          logger.error('Failed to track event:', { error: result.error });
        }
      } catch (error) {
        logger.error('Error tracking event:', error as Error);
      }
    },
    [isReady, isEnabled]
  );

  const trackPageView = useCallback(
    async (url: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.kg?.posthogTrackPageView) {
        return;
      }

      try {
        const result = await window.kg.posthogTrackPageView(url, properties);

        if (!result.success) {
          logger.error('Failed to track page view:', { error: result.error });
        }
      } catch (error) {
        logger.error('Error tracking page view:', error as Error);
      }
    },
    [isReady, isEnabled]
  );

  const identifyUser = useCallback(
    async (userId: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.kg?.posthogIdentifyUser) return;

      try {
        const result = await window.kg.posthogIdentifyUser(userId, properties);
        if (!result.success) {
          logger.error('Failed to identify user:', { error: result.error });
        }
      } catch (error) {
        logger.error('Failed to identify user:', error as Error);
      }
    },
    [isReady, isEnabled]
  );

  const setOrganizationContext = useCallback(
    async (organizationId: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.kg?.posthogSetOrganizationContext)
        return;

      try {
        const result = await window.kg.posthogSetOrganizationContext(
          organizationId,
          properties
        );
        if (!result.success) {
          logger.error('Failed to set organization context:', {
            error: result.error,
          });
        }
      } catch (error) {
        logger.error('Failed to set organization context:', error as Error);
      }
    },
    [isReady, isEnabled]
  );

  const isFeatureEnabled = useCallback(
    async (flag: string): Promise<boolean> => {
      if (!isReady || !isEnabled || !window.kg?.posthogIsFeatureEnabled)
        return false;

      try {
        const result = await window.kg.posthogIsFeatureEnabled(flag);
        return result.success ? result.data : false;
      } catch (error) {
        logger.error('Failed to check feature flag:', error as Error);
        return false;
      }
    },
    [isReady, isEnabled]
  );

  const trackBatch = useCallback(
    async (
      events: Array<{ event: string; properties?: Record<string, any> }>
    ) => {
      if (!isReady || !isEnabled || !window.kg?.posthogTrackBatch) return;

      try {
        const result = await window.kg.posthogTrackBatch(events);
        if (!result.success) {
          logger.error('Failed to track batch events:', {
            error: result.error,
          });
        }
      } catch (error) {
        logger.error('Failed to track batch events:', error as Error);
      }
    },
    [isReady, isEnabled]
  );

  const flush = useCallback(async () => {
    if (!isReady || !isEnabled || !window.kg?.posthogFlush) return;

    try {
      const result = await window.kg.posthogFlush();
      if (!result.success) {
        logger.error('Failed to flush analytics:', { error: result.error });
      }
    } catch (error) {
      logger.error('Failed to flush analytics:', error as Error);
    }
  }, [isReady, isEnabled]);

  return {
    trackEvent,
    trackPageView,
    identifyUser,
    setOrganizationContext,
    isFeatureEnabled,
    trackBatch,
    flush,
    isReady,
    isEnabled,
    refreshStatus,
  };
};

export default usePostHogAnalytics;
