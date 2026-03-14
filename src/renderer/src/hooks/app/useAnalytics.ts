// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useCallback } from 'react';
import { analytics, trackEvent, trackPage } from '../../utils/analytics';
import { logger } from '../../utils/logger';

/**
 * React hook for analytics tracking
 * Provides convenient methods for tracking user interactions
 */
export const useAnalytics = () => {
  // Track page view on mount
  useEffect(() => {
    const pageName = window.location.pathname.replace('/', '') || 'home';
    trackPage(pageName);
  }, []);

  // Memoized tracking functions
  const track = useCallback(
    (event: string, properties?: Record<string, any>) => {
      return trackEvent(event, properties);
    },
    []
  );

  const trackClick = useCallback(
    (element: string, properties?: Record<string, any>) => {
      return trackEvent('click', { element, ...properties });
    },
    []
  );

  const trackFormSubmit = useCallback(
    (formName: string, properties?: Record<string, any>) => {
      return trackEvent('form_submit', { form_name: formName, ...properties });
    },
    []
  );

  const trackFeatureUsage = useCallback(
    (feature: string, properties?: Record<string, any>) => {
      return trackEvent('feature_used', { feature, ...properties });
    },
    []
  );

  const trackError = useCallback(
    (error: Error, context?: Record<string, any>) => {
      logger.error('Tracked error', { error, context });
      return analytics.track('error', {
        error_name: error.name,
        error_message: error.message,
        source: 'renderer',
        action: 'ui_interaction',
        ...context,
      });
    },
    []
  );

  return {
    track,
    trackClick,
    trackFormSubmit,
    trackFeatureUsage,
    trackError,
    analytics,
  };
};

/**
 * Higher-order component for automatic analytics tracking
 */
export const withAnalytics =
  (componentName: string) =>
  <P extends object>(
    WrappedComponent: React.ComponentType<P>
  ): React.ComponentType<P> => {
    const AnalyticsWrapper: React.FC<P> = (props: P) => {
      const { trackFeatureUsage } = useAnalytics();

      useEffect(() => {
        void trackFeatureUsage('component_viewed', {
          component: componentName,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only track on mount
      }, []);

      return React.createElement(WrappedComponent, props);
    };

    return AnalyticsWrapper;
  };

/**
 * Hook for tracking user interactions with automatic error handling
 */
export const useTrackInteraction = () => {
  const { track, trackError } = useAnalytics();

  const trackInteraction = useCallback(
    async (
      eventName: string,
      action: () => Promise<void> | void,
      properties?: Record<string, any>
    ) => {
      try {
        await track(eventName, properties);
        await action();
      } catch (error) {
        if (error instanceof Error) {
          await trackError(error, { event: eventName, ...properties });
        }
        throw error; // Re-throw to allow component error handling
      }
    },
    [track, trackError]
  );

  return trackInteraction;
};

export default useAnalytics;
