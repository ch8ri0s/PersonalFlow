// SPDX-License-Identifier: EUPL-1.2
/**
 * API utilities for renderer process
 * Provides type-safe access to Electron IPC methods exposed via preload script
 */
import { logger } from './logger';

/**
 * API wrapper for renderer process IPC communication
 * Uses the window.kg object exposed by the preload script
 */
export const api = {
  /**
   * Invoke an IPC method with arguments
   */
  invoke: (channel: string, ...args: any[]): Promise<any> => {
    if (typeof window !== 'undefined' && window.kg && window.kg.invoke) {
      return window.kg.invoke(channel, ...args);
    }
    // Fallback for testing environments
    logger.warn(
      `API invoke called with channel "${channel}" but window.kg is not available`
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
    if (typeof window !== 'undefined' && window.kg && window.kg.on) {
      return window.kg.on(channel, listener);
    }
    // Fallback for testing environments
    logger.warn(
      `API event listener registration called for channel "${channel}" but window.kg is not available`
    );
    return null;
  },

  /**
   * Get analytics status
   */
  analyticsGetStatus: (): Promise<{
    enabled: boolean;
    providerConfigured: boolean;
  }> => {
    if (typeof window !== 'undefined' && window.kg && window.kg.invoke) {
      return window.kg.invoke('analytics:getStatus', {});
    }
    // Fallback for testing environments
    logger.warn('API analyticsGetStatus called but window.kg is not available');
    return Promise.resolve({ enabled: false, providerConfigured: false });
  },
};

// Export type for TypeScript support
export type ApiType = typeof api;
