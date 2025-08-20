import { useCallback, useEffect, useState } from 'react'
import { logger } from '../utils/logger'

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
      try {
        if (window.api?.posthogGetStatus) {
          const status = await window.api.posthogGetStatus()
          
          if (status.success) {
            setIsReady(status.data.available)
            setIsEnabled(status.data.enabled)
          } else {
            setIsReady(false)
            setIsEnabled(false)
          }
        } else {
          setIsReady(false)
          setIsEnabled(false)
        }
      } catch (error) {
        logger.error('Failed to check analytics status:', error as Error)
        setIsReady(false)
        setIsEnabled(false)
      }
    }

    checkAnalyticsStatus()
  }, [])

  const refreshStatus = useCallback(async () => {
    try {
      if (window.api?.posthogGetStatus) {
        const status = await window.api.posthogGetStatus();
        if (status.success) {
          setIsReady(status.data.available);
          setIsEnabled(status.data.enabled);
        }
      }
    } catch (error) {
      logger.error('Failed to refresh analytics status:', error as Error);
    }
  }, [])

  const trackEvent = useCallback(
    async (event: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.api?.posthogTrackEvent) {
        return;
      }

      try {
        const result = await window.api.posthogTrackEvent(event, properties);
        
        if (!result.success) {
          logger.error('Failed to track event:', { error: result.error });
        }
      } catch (error) {
        logger.error('Error tracking event:', error as Error);
      }
    },
    [isReady, isEnabled]
  )

  const trackPageView = useCallback(
    async (url: string, properties?: Record<string, any>) => {
      if (!isReady || !isEnabled || !window.api?.posthogTrackPageView) {
        return;
      }

      try {
        const result = await window.api.posthogTrackPageView(url, properties);
        
        if (!result.success) {
          logger.error('Failed to track page view:', { error: result.error });
        }
      } catch (error) {
        logger.error('Error tracking page view:', error as Error);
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
          logger.error('Failed to identify user:', { error: result.error })
        }
      } catch (error) {
        logger.error('Failed to identify user:', error as Error)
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
          logger.error('Failed to set organization context:', { error: result.error })
        }
      } catch (error) {
        logger.error('Failed to set organization context:', error as Error)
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
        logger.error('Failed to check feature flag:', error as Error)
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
          logger.error('Failed to track batch events:', { error: result.error })
        }
      } catch (error) {
        logger.error('Failed to track batch events:', error as Error)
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
          logger.error('Failed to flush analytics:', { error: result.error })
        }
      } catch (error) {
        logger.error('Failed to flush analytics:', error as Error)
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