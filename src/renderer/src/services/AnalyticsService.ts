// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../utils/logger';

interface IAnalyticsService {
  trackEvent(event: string, properties?: Record<string, any>): Promise<void>;
  trackPageView(url: string, properties?: Record<string, any>): Promise<void>;
  identifyUser(userId: string, properties?: Record<string, any>): Promise<void>;
  flush(): Promise<void>;
}

class AnalyticsService implements IAnalyticsService {
  async trackEvent(
    event: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!window.kg?.analyticsTrack) {
      logger.warn('Analytics API not available');
      return;
    }

    try {
      await window.kg.analyticsTrack(event, properties);
    } catch (error) {
      logger.error('Failed to track event:', { error });
    }
  }

  async trackPageView(
    url: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!window.kg?.analyticsPage) {
      logger.warn('Analytics API not available');
      return;
    }

    try {
      await window.kg.analyticsPage(url, properties);
    } catch (error) {
      logger.error('Failed to track page view:', { error });
    }
  }

  async identifyUser(
    userId: string,
    properties?: Record<string, any>
  ): Promise<void> {
    if (!window.kg?.analyticsIdentify) {
      logger.warn('Analytics API not available');
      return;
    }

    try {
      await window.kg.analyticsIdentify(userId, properties);
    } catch (error) {
      logger.error('Failed to identify user:', { error });
    }
  }

  async flush(): Promise<void> {
    if (!window.kg?.analyticsFlush) {
      logger.warn('Analytics API not available');
      return;
    }

    try {
      await window.kg.analyticsFlush();
    } catch (error) {
      logger.error('Failed to flush analytics:', { error });
    }
  }
}

export const analyticsService = new AnalyticsService();
export default analyticsService;
