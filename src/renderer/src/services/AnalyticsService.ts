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
    try {
      await window.kg?.invoke('analytics:track', { event, properties });
    } catch (error) {
      logger.error('Failed to track event:', { error });
    }
  }

  async trackPageView(
    url: string,
    properties?: Record<string, any>
  ): Promise<void> {
    try {
      await window.kg?.invoke('analytics:page', { page: url, properties });
    } catch (error) {
      logger.error('Failed to track page view:', { error });
    }
  }

  async identifyUser(
    _userId: string,
    _properties?: Record<string, any>
  ): Promise<void> {
    // identify is no longer supported in dumb-pipe mode
    logger.debug('identifyUser is a no-op in dumb-pipe analytics mode');
  }

  async flush(): Promise<void> {
    try {
      await window.kg?.invoke('analytics:flush', {});
    } catch (error) {
      logger.error('Failed to flush analytics:', { error });
    }
  }
}

export const analyticsService = new AnalyticsService();
export default analyticsService;
