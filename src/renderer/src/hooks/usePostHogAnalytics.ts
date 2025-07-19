import { useCallback, useEffect, useState } from 'react'

interface UseAnalyticsReturn {
  trackEvent: (event: string, properties?: Record<string, any>) => Promise<void>
  trackPageView: (url: string, properties?: Record<string, any>) => Promise<void>
  identifyUser: (userId: string, properties?: Record<string, any>) => Promise<void>
  setOrganizationContext: (organizationId: string, properties?: Record<string, any>) => Promise<void>
  isFeatureEnabled: (flag: string) => Promise<boolean>
  trackBatch: (events: Array<{ event: string; properties?: Record<string, any> }>) => Promise<void>
  flush: () => Promise<void>
  isReady: boolean
  isEnabled: boolean
  refreshStatus: () => Promise<void>
}

export const usePostHogAnalytics = (): UseAnalyticsReturn => {
  const [isReady, setIsReady] = useState(false)
  const [isEnabled, setIsEnabled] = useState(false)

  useEffect(() => {
    // Check if analytics is available and enabled
    const checkAnalyticsStatus = async () => {
      console.log('[PostHog Hook] Checking analytics status...', {
        hasWindowApi: !!window.api,
        hasPostHogGetStatus: !!window.api?.posthogGetStatus
      });

      try {
        if (window.api?.posthogGetStatus) {
          console.log('[PostHog Hook] Calling posthogGetStatus...');
          const status = await window.api.posthogGetStatus()
          
          console.log('[PostHog Hook] Analytics status received', {
            success: status.success,
            data: status.data,
            error: status.error
          });

          if (status.success) {
            setIsReady(status.data.available)
            setIsEnabled(status.data.enabled)
            console.log('[PostHog Hook] Analytics status set', {
              isReady: status.data.available,
              isEnabled: status.data.enabled
            });
          } else {
            console.warn('[PostHog Hook] Analytics status failed', status.error);
            setIsReady(false)
            setIsEnabled(false)
          }
        } else {
          console.warn('[PostHog Hook] No posthogGetStatus API available');
          setIsReady(false)
          setIsEnabled(false)
        }
      } catch (error) {
        console.error('[PostHog Hook] Failed to check analytics status:', error)
        setIsReady(false)
        setIsEnabled(false)
      }
    }

    checkAnalyticsStatus()
  }, [])

  const refreshStatus = useCallback(async () => {
    console.log('[PostHog Hook] Refreshing analytics status...');
    try {
      if (window.api?.posthogGetStatus) {
        const status = await window.api.posthogGetStatus();
        console.log('[PostHog Hook] Refreshed analytics status', {
          success: status.success,
          data: status.data
        });
        if (status.success) {
          setIsReady(status.data.available);
          setIsEnabled(status.data.enabled);
        }
      }
    } catch (error) {
      console.error('[PostHog Hook] Failed to refresh analytics status:', error);
    }
  }, [])

  const trackEvent = useCallback(
    async (event: string, properties?: Record<string, any>) => {
      console.log('[PostHog Hook] trackEvent called', { 
        event, 
        properties, 
        isReady, 
        isEnabled,
        hasWindowApi: !!window.api?.posthogTrackEvent
      });

      if (!isReady || !isEnabled || !window.api?.posthogTrackEvent) {
        console.warn('[PostHog Hook] Event not sent - conditions not met', {
          isReady,
          isEnabled,
          hasWindowApi: !!window.api?.posthogTrackEvent
        });
        return;
      }

      try {
        console.log('[PostHog Hook] Sending event to main process', { event, properties });
        const result = await window.api.posthogTrackEvent(event, properties);
        
        if (!result.success) {
          console.error('[PostHog Hook] Failed to track event:', result.error);
        } else {
          console.log('[PostHog Hook] Event tracked successfully', { event });
        }
      } catch (error) {
        console.error('[PostHog Hook] Error tracking event:', error);
      }
    },
    [isReady, isEnabled]
  )

  const trackPageView = useCallback(
    async (url: string, properties?: Record<string, any>) => {
      console.log('[PostHog Hook] trackPageView called', { 
        url, 
        properties, 
        isReady, 
        isEnabled,
        hasWindowApi: !!window.api?.posthogTrackPageView
      });

      if (!isReady || !isEnabled || !window.api?.posthogTrackPageView) {
        console.warn('[PostHog Hook] Page view not sent - conditions not met', {
          isReady,
          isEnabled,
          hasWindowApi: !!window.api?.posthogTrackPageView
        });
        return;
      }

      try {
        console.log('[PostHog Hook] Sending page view to main process', { url, properties });
        const result = await window.api.posthogTrackPageView(url, properties);
        
        if (!result.success) {
          console.error('[PostHog Hook] Failed to track page view:', result.error);
        } else {
          console.log('[PostHog Hook] Page view tracked successfully', { url });
        }
      } catch (error) {
        console.error('[PostHog Hook] Error tracking page view:', error);
      }
    },
    [isReady, isEnabled]
  )

  const identifyUser = useCallback(
    async (userId: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.api?.posthogIdentifyUser) return

      try {
        const result = await window.api.posthogIdentifyUser(userId, properties)
        if (!result.success) {
          console.error('Failed to identify user:', result.error)
        }
      } catch (error) {
        console.error('Failed to identify user:', error)
      }
    },
    [isReady, isEnabled]
  )

  const setOrganizationContext = useCallback(
    async (organizationId: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.api?.posthogSetOrganizationContext) return

      try {
        const result = await window.api.posthogSetOrganizationContext(organizationId, properties)
        if (!result.success) {
          console.error('Failed to set organization context:', result.error)
        }
      } catch (error) {
        console.error('Failed to set organization context:', error)
      }
    },
    [isReady, isEnabled]
  )

  const isFeatureEnabled = useCallback(
    async (flag: string): Promise<boolean> => {
      if (!isReady || !isEnabled || !window.api?.posthogIsFeatureEnabled) return false

      try {
        const result = await window.api.posthogIsFeatureEnabled(flag)
        return result.success ? result.data : false
      } catch (error) {
        console.error('Failed to check feature flag:', error)
        return false
      }
    },
    [isReady, isEnabled]
  )

  const trackBatch = useCallback(
    async (events: Array<{ event: string; properties?: Record<string, any> }>) => {
      if (!isReady || !isEnabled || !window.api?.posthogTrackBatch) return

      try {
        const result = await window.api.posthogTrackBatch(events)
        if (!result.success) {
          console.error('Failed to track batch events:', result.error)
        }
      } catch (error) {
        console.error('Failed to track batch events:', error)
      }
    },
    [isReady, isEnabled]
  )

  const flush = useCallback(
    async () => {
      if (!isReady || !isEnabled || !window.api?.posthogFlush) return

      try {
        const result = await window.api.posthogFlush()
        if (!result.success) {
          console.error('Failed to flush analytics:', result.error)
        }
      } catch (error) {
        console.error('Failed to flush analytics:', error)
      }
    },
    [isReady, isEnabled]
  )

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
    refreshStatus
  }
}

export default usePostHogAnalytics