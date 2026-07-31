// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../utils/logger';

interface IAnalyticsService {
  trackEvent(event: string, properties?: Record<string, any>): Promise<void>;
  trackPageView(url: string, properties?: Record<string, any>): Promise<void>;
  flush(): Promise<void>;
  trackClick(element: string, properties?: Record<string, any>): Promise<void>;
  trackFormSubmit(
    formName: string,
    properties?: Record<string, any>
  ): Promise<void>;
  trackFeatureUsed(
    feature: string,
    properties?: Record<string, any>
  ): Promise<void>;
  trackSearch(
    query: string,
    results: number,
    properties?: Record<string, any>
  ): Promise<void>;
  trackError(error: Error, context?: Record<string, any>): Promise<void>;
  getStatus(): Promise<{ enabled: boolean; providerConfigured: boolean }>;
}

class AnalyticsService implements IAnalyticsService {
  async trackEvent(
    event: string,
    properties?: Record<string, any>
  ): Promise<void> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg?.invoke('analytics:track', { event, properties });
    } catch (error) {
      logger.debug('Failed to track event:', { error });
    }
  }

  async trackPageView(
    url: string,
    properties?: Record<string, any>
  ): Promise<void> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg?.invoke('analytics:page', { page: url, properties });
    } catch (error) {
      logger.debug('Failed to track page view:', { error });
    }
  }

  async flush(): Promise<void> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg?.invoke('analytics:flush', {});
    } catch (error) {
      logger.debug('Failed to flush analytics:', { error });
    }
  }

  async trackClick(
    element: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.trackEvent('click', { element, ...properties });
  }

  async trackFormSubmit(
    formName: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.trackEvent('form_submit', {
      form_name: formName,
      ...properties,
    });
  }

  async trackFeatureUsed(
    feature: string,
    properties?: Record<string, any>
  ): Promise<void> {
    return this.trackEvent('feature_used', { feature, ...properties });
  }

  async trackSearch(
    query: string,
    results: number,
    properties?: Record<string, any>
  ): Promise<void> {
    // Never send the query text — it is user data (typically a person's name).
    return this.trackEvent('search', {
      searchLength: query.length,
      results,
      ...properties,
    });
  }

  async trackError(error: Error, context?: Record<string, any>): Promise<void> {
    return this.trackEvent('error', {
      error_name: error.name,
      error_message: error.message,
      error_stack: error.stack,
      ...context,
    });
  }

  async getStatus(): Promise<{
    enabled: boolean;
    providerConfigured: boolean;
  }> {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg?.invoke('analytics:getStatus', {});
      return result?.data ?? { enabled: false, providerConfigured: false };
    } catch {
      return { enabled: false, providerConfigured: false };
    }
  }
}

export const analyticsService = new AnalyticsService();
export default analyticsService;
