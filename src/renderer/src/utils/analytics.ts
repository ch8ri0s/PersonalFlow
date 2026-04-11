// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';
import { analyticsClient } from '../ipc/clients';
/**
 * Analytics utility for the renderer process.
 * Thin wrapper over analytics:* IPC channels.
 * Consent is enforced server-side by TelemetryService — no client-side gate.
 */

class Analytics {
  /**
   * Track a user action or event
   */
  async track(event: string, properties?: Record<string, any>): Promise<void> {
    try {
      await analyticsClient.track({
        event,
        properties: properties || {},
      });
    } catch (error) {
      logger.debug('Analytics track failed:', { error });
    }
  }

  /**
   * Track page navigation
   */
  async page(
    pageName: string,
    properties?: Record<string, any>
  ): Promise<void> {
    try {
      await analyticsClient.page({
        name: pageName,
        properties: {
          ...properties,
          url: window.location.pathname,
          referrer: document.referrer,
          title: document.title,
        },
      });
    } catch (error) {
      logger.debug('Analytics page failed:', { error });
    }
  }

  /**
   * Flush pending events
   */
  async flush(): Promise<void> {
    try {
      await analyticsClient.flush();
    } catch (error) {
      logger.debug('Analytics flush failed:', { error });
    }
  }

  /**
   * Track common UI interactions
   */
  async trackClick(
    element: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.track('click', { element, ...properties });
  }

  async trackFormSubmit(
    formName: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.track('form_submit', { form_name: formName, ...properties });
  }

  async trackSearch(
    query: string,
    results: number,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.track('search', { query, results, ...properties });
  }

  async trackFeatureUsed(
    feature: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.track('feature_used', { feature, ...properties });
  }
}

// Create and export singleton instance
export const analytics = new Analytics();

// Export the class for testing
export { Analytics };

// Export common tracking methods for convenience
export const trackEvent = (event: string, properties?: Record<string, any>) =>
  analytics.track(event, properties);

export const trackPage = (pageName: string, properties?: Record<string, any>) =>
  analytics.page(pageName, properties);

export const trackClick = (element: string, properties?: Record<string, any>) =>
  analytics.trackClick(element, properties);

export const trackFeature = (
  feature: string,
  properties?: Record<string, any>
) => analytics.trackFeatureUsed(feature, properties);
