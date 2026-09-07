// SPDX-License-Identifier: EUPL-1.2
/**
 * API utilities for renderer process
 * Provides type-safe access to Electron IPC methods exposed via preload script
 */
import { logger } from './logger';
import { analyticsClient } from '../ipc/clients';

/**
 * API wrapper for renderer process IPC communication
 * Uses the window.kg object exposed by the preload script
 */
export const api = {
  /**
   * Invoke an IPC method with arguments
   * @deprecated Use typed clients in `src/renderer/src/ipc/clients.ts`.
   */
  invoke: (channel: string, ...args: any[]): Promise<any> => {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    if (typeof window !== 'undefined' && window.kg && window.kg.invoke) {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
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
   * @deprecated Use typed event clients from `@/ipc/clients` instead (e.g. `exportEvents.on(...)`)
   */
  on: (
    channel: string,
    listener: (...args: any[]) => void
  ): (() => void) | null => {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    if (typeof window !== 'undefined' && window.kg && window.kg.on) {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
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
    return analyticsClient.getStatus({}).then((result: any) => {
      if (result?.success && result.data) {
        return result.data;
      }
      return { enabled: false, providerConfigured: false };
    });
  },
};

// Export type for TypeScript support
export type ApiType = typeof api;
