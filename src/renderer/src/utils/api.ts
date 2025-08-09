/**
 * API utilities for renderer process
 * Provides type-safe access to Electron IPC methods exposed via preload script
 */

// Extend the Window interface to include our API
declare global {
  interface Window {
    api: {
      invoke: (channel: string, ...args: any[]) => Promise<any>;
      getContacts: () => Promise<any[]>;
      on: (
        channel: string,
        listener: (...args: any[]) => void
      ) => (() => void) | null;
      analyticsGetStatus: () => Promise<{
        enabled: boolean;
        userId: string | null;
        sessionId: string;
      }>;
      [key: string]: any;
    };
  }
}

/**
 * API wrapper for renderer process IPC communication
 * Uses the window.api object exposed by the preload script
 */
export const api = {
  /**
   * Invoke an IPC method with arguments
   */
  invoke: (channel: string, ...args: any[]): Promise<any> => {
    if (typeof window !== 'undefined' && window.api && window.api.invoke) {
      return window.api.invoke(channel, ...args);
    }
    // Fallback for testing environments
    console.warn(
      `API invoke called with channel "${channel}" but window.api is not available`
    );
    return Promise.resolve(null);
  },

  /**
   * Register event listeners
   */
  on: (
    channel: string,
    listener: (...args: any[]) => void
  ): (() => void) | null => {
    if (typeof window !== 'undefined' && window.api && window.api.on) {
      return window.api.on(channel, listener);
    }
    // Fallback for testing environments
    console.warn(
      `API event listener registration called for channel "${channel}" but window.api is not available`
    );
    return null;
  },

  /**
   * Get analytics status (commonly used method)
   */
  analyticsGetStatus: (): Promise<{
    enabled: boolean;
    userId: string | null;
    sessionId: string;
  }> => {
    if (
      typeof window !== 'undefined' &&
      window.api &&
      window.api.analyticsGetStatus
    ) {
      return window.api.analyticsGetStatus();
    }
    // Fallback for testing environments
    console.warn(
      'API analyticsGetStatus called but window.api is not available'
    );
    return Promise.resolve({ enabled: false, userId: null, sessionId: '' });
  },
};

// Export type for TypeScript support
export type ApiType = typeof api;
