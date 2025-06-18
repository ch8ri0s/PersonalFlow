/**
 * Analytics utility for the renderer process
 * Provides easy-to-use methods for tracking user interactions
 */

declare global {
  interface Window {
    api: {
      analyticsTrack: (event: string, properties?: Record<string, any>) => Promise<void>;
      analyticsPage: (pageName: string, properties?: Record<string, any>) => Promise<void>;
      analyticsIdentify: (userId?: string, properties?: Record<string, any>) => Promise<void>;
      analyticsTrackError: (errorData: {
        error: { name: string; message: string; stack?: string };
        context?: Record<string, any>;
        userId?: string;
        service?: string;
        action?: string;
      }) => Promise<void>;
      analyticsGetStatus: () => Promise<{ enabled: boolean; userId: string | null; sessionId: string }>;
      analyticsEnable: (apiKey?: string, host?: string) => Promise<{ success: boolean; error?: string }>;
      analyticsDisable: () => Promise<{ success: boolean; error?: string }>;
      analyticsFlush: () => Promise<void>;
    };
  }
}

class Analytics {
  private isEnabled = false;
  private userId: string | null = null;

  constructor() {
    // Initialize status on creation
    this.initializeStatus();
  }

  private async initializeStatus(): Promise<void> {
    try {
      const status = await window.api.analyticsGetStatus();
      this.isEnabled = status.enabled;
      this.userId = status.userId;
    } catch (error) {
      console.debug('Failed to get analytics status:', error);
    }
  }

  /**
   * Track a user action or event
   */
  async track(event: string, properties?: Record<string, any>): Promise<void> {
    try {
      await window.api.analyticsTrack(event, {
        ...properties,
        timestamp: new Date().toISOString(),
        url: window.location.pathname
      });
    } catch (error) {
      console.debug('Analytics track failed:', error);
    }
  }

  /**
   * Track page navigation
   */
  async page(pageName: string, properties?: Record<string, any>): Promise<void> {
    try {
      await window.api.analyticsPage(pageName, {
        ...properties,
        url: window.location.pathname,
        referrer: document.referrer,
        title: document.title
      });
    } catch (error) {
      console.debug('Analytics page failed:', error);
    }
  }

  /**
   * Identify the current user
   */
  async identify(userId?: string, properties?: Record<string, any>): Promise<void> {
    try {
      await window.api.analyticsIdentify(userId, properties);
      this.userId = userId || this.userId;
    } catch (error) {
      console.debug('Analytics identify failed:', error);
    }
  }

  /**
   * Track an error for debugging
   */
  async trackError(
    error: Error,
    context?: Record<string, any>,
    service?: string,
    action?: string
  ): Promise<void> {
    try {
      await window.api.analyticsTrackError({
        error: {
          name: error.name,
          message: error.message,
          stack: error.stack
        },
        context: {
          ...context,
          url: window.location.pathname,
          userAgent: navigator.userAgent
        },
        userId: this.userId || undefined,
        service,
        action
      });
    } catch (trackingError) {
      console.debug('Analytics error tracking failed:', trackingError);
    }
  }

  /**
   * Enable analytics with user consent
   */
  async enable(apiKey?: string, host?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const result = await window.api.analyticsEnable(apiKey, host);
      if (result.success) {
        this.isEnabled = true;
        await this.track('analytics_enabled');
      }
      return result;
    } catch (error) {
      console.error('Failed to enable analytics:', error);
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Disable analytics and clear data
   */
  async disable(): Promise<{ success: boolean; error?: string }> {
    try {
      const result = await window.api.analyticsDisable();
      if (result.success) {
        this.isEnabled = false;
        this.userId = null;
      }
      return result;
    } catch (error) {
      console.error('Failed to disable analytics:', error);
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Get current analytics status
   */
  async getStatus(): Promise<{ enabled: boolean; userId: string | null; sessionId: string }> {
    try {
      const status = await window.api.analyticsGetStatus();
      this.isEnabled = status.enabled;
      this.userId = status.userId;
      return status;
    } catch (error) {
      console.debug('Failed to get analytics status:', error);
      return { enabled: false, userId: null, sessionId: '' };
    }
  }

  /**
   * Flush pending events
   */
  async flush(): Promise<void> {
    try {
      await window.api.analyticsFlush();
    } catch (error) {
      console.debug('Analytics flush failed:', error);
    }
  }

  /**
   * Track common UI interactions
   */
  async trackClick(element: string, properties?: Record<string, any>): Promise<void> {
    return this.track('click', { element, ...properties });
  }

  async trackFormSubmit(formName: string, properties?: Record<string, any>): Promise<void> {
    return this.track('form_submit', { form_name: formName, ...properties });
  }

  async trackSearch(query: string, results: number, properties?: Record<string, any>): Promise<void> {
    return this.track('search', { query, results, ...properties });
  }

  async trackFeatureUsed(feature: string, properties?: Record<string, any>): Promise<void> {
    return this.track('feature_used', { feature, ...properties });
  }

  /**
   * Check if analytics is enabled
   */
  get enabled(): boolean {
    return this.isEnabled;
  }

  /**
   * Get current user ID
   */
  get currentUserId(): string | null {
    return this.userId;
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

export const trackError = (error: Error, context?: Record<string, any>, service?: string, action?: string) => 
  analytics.trackError(error, context, service, action);

export const trackClick = (element: string, properties?: Record<string, any>) => 
  analytics.trackClick(element, properties);

export const trackFeature = (feature: string, properties?: Record<string, any>) => 
  analytics.trackFeatureUsed(feature, properties);