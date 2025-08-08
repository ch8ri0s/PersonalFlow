import { ServiceResult } from '../../../types/services'

interface IAnalyticsService {
  trackEvent(event: string, properties?: Record<string, any>): Promise<void>
  trackPageView(url: string, properties?: Record<string, any>): Promise<void>
  identifyUser(userId: string, properties?: Record<string, any>): Promise<void>
  flush(): Promise<void>
}

class AnalyticsService implements IAnalyticsService {
  async trackEvent(event: string, properties?: Record<string, any>): Promise<void> {
    if (!window.api?.analyticsTrack) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.api.analyticsTrack(event, properties)
    } catch (error) {
      console.error('Failed to track event:', error)
    }
  }

  async trackPageView(url: string, properties?: Record<string, any>): Promise<void> {
    if (!window.api?.analyticsPage) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.api.analyticsPage(url, properties)
    } catch (error) {
      console.error('Failed to track page view:', error)
    }
  }

  async identifyUser(userId: string, properties?: Record<string, any>): Promise<void> {
    if (!window.api?.analyticsIdentify) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.api.analyticsIdentify(userId, properties)
    } catch (error) {
      console.error('Failed to identify user:', error)
    }
  }

  async flush(): Promise<void> {
    if (!window.api?.analyticsFlush) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.api.analyticsFlush()
    } catch (error) {
      console.error('Failed to flush analytics:', error)
    }
  }
}

export const analyticsService = new AnalyticsService()
export default analyticsService