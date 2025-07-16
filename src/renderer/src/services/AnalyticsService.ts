import { ServiceResult } from '../../../types/services'

interface AnalyticsService {
  trackEvent(event: string, properties?: Record<string, any>): Promise<void>
  trackPageView(url: string, properties?: Record<string, any>): Promise<void>
  identifyUser(userId: string, properties?: Record<string, any>): Promise<void>
  flush(): Promise<void>
}

class AnalyticsService implements AnalyticsService {
  async trackEvent(event: string, properties?: Record<string, any>): Promise<void> {
    if (!window.electronAPI?.analyticsTrack) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.electronAPI.analyticsTrack(event, properties)
    } catch (error) {
      console.error('Failed to track event:', error)
    }
  }

  async trackPageView(url: string, properties?: Record<string, any>): Promise<void> {
    if (!window.electronAPI?.analyticsPage) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.electronAPI.analyticsPage(url, properties)
    } catch (error) {
      console.error('Failed to track page view:', error)
    }
  }

  async identifyUser(userId: string, properties?: Record<string, any>): Promise<void> {
    if (!window.electronAPI?.analyticsIdentify) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.electronAPI.analyticsIdentify(userId, properties)
    } catch (error) {
      console.error('Failed to identify user:', error)
    }
  }

  async flush(): Promise<void> {
    if (!window.electronAPI?.analyticsFlush) {
      console.warn('Analytics API not available')
      return
    }
    
    try {
      await window.electronAPI.analyticsFlush()
    } catch (error) {
      console.error('Failed to flush analytics:', error)
    }
  }
}

export const analyticsService = new AnalyticsService()
export default analyticsService