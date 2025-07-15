import { useCallback } from 'react'
import { analyticsService } from '../services/AnalyticsService'

interface UseAnalyticsReturn {
  trackEvent: (event: string, properties?: Record<string, any>) => Promise<void>
  trackPageView: (url: string, properties?: Record<string, any>) => Promise<void>
  identifyUser: (userId: string, properties?: Record<string, any>) => Promise<void>
  flush: () => Promise<void>
}

export const usePostHogAnalytics = (): UseAnalyticsReturn => {
  const trackEvent = useCallback(
    async (event: string, properties?: Record<string, any>) => {
      await analyticsService.trackEvent(event, properties)
    },
    []
  )

  const trackPageView = useCallback(
    async (url: string, properties?: Record<string, any>) => {
      await analyticsService.trackPageView(url, properties)
    },
    []
  )

  const identifyUser = useCallback(
    async (userId: string, properties?: Record<string, any>) => {
      await analyticsService.identifyUser(userId, properties)
    },
    []
  )

  const flush = useCallback(
    async () => {
      await analyticsService.flush()
    },
    []
  )

  return {
    trackEvent,
    trackPageView,
    identifyUser,
    flush
  }
}

export default usePostHogAnalytics