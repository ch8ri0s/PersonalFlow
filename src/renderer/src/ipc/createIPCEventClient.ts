// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Event Client Factory
 *
 * Creates type-safe event subscription clients for IPC push events.
 * Companion to createIPCClient (which handles request/response).
 *
 * Usage:
 *   import { createIPCEventClient } from '@/ipc/createIPCEventClient';
 *   import type { ExportEvents } from '@/ipc/events/exportEvents';
 *
 *   const exportEvents = createIPCEventClient<ExportEvents>({ channelPrefix: 'export' });
 *   const unsub = exportEvents.on('progress', (data) => console.log(data.percentage));
 *   // later: unsub();
 */

import { logger } from '../utils/logger';
import { deepTransformKeysToCamel } from './transforms';

/**
 * Constraint for event map types.
 * Each key is an event name, each value is the payload type.
 * Use `void` for events that carry no data.
 */
// Using Record<string, unknown> would require index signatures on all event maps.
// We use a plain object constraint instead so interfaces work naturally.
export type IPCEventMap = object;

/**
 * Cleanup function returned by event subscriptions.
 */
export type Unsubscribe = () => void;

/**
 * A typed event client for subscribing to IPC push events.
 */
export interface IPCEventClient<TEvents extends IPCEventMap> {
  on<K extends keyof TEvents & string>(
    event: K,
    callback: (data: TEvents[K]) => void
  ): Unsubscribe;

  off<K extends keyof TEvents & string>(
    event: K,
    callback?: (data: TEvents[K]) => void
  ): void;

  removeAllListeners<K extends keyof TEvents & string>(event?: K): void;
}

/**
 * Configuration for event client creation
 */
export interface IPCEventClientConfig {
  /**
   * Channel prefix prepended to event names.
   * e.g. prefix 'export' + event 'progress' → channel 'export:progress'
   * If omitted, event names are used as-is (for top-level channels like 'update-available').
   */
  channelPrefix?: string;

  /**
   * Transform event payload keys from snake_case to camelCase.
   * @default false
   */
  transformToCamelCase?: boolean;
}

/**
 * Check if the KG event API is available
 */
const isEventApiAvailable = (): boolean => {
  return (
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.kg !== undefined &&
    typeof globalThis.window.kg.on === 'function'
  );
};

/**
 * Build the full IPC channel name from prefix + event name.
 */
const buildChannel = (prefix: string | undefined, event: string): string => {
  return prefix ? `${prefix}:${event}` : event;
};

/**
 * Creates a type-safe IPC event client.
 *
 * @template TEvents - Interface mapping event names to their payload types
 * @param config - Optional configuration
 * @returns A typed event client with on/off/removeAllListeners methods
 *
 * @example
 * ```typescript
 * interface ExportEvents {
 *   progress: { current: number; total: number; percentage: number };
 * }
 *
 * const exportEvents = createIPCEventClient<ExportEvents>({ channelPrefix: 'export' });
 *
 * // Type-safe subscription
 * const unsub = exportEvents.on('progress', (data) => {
 *   console.log(data.percentage); // TypeScript knows this is number
 * });
 *
 * // Cleanup
 * unsub();
 * ```
 */
export function createIPCEventClient<TEvents extends IPCEventMap>(
  config: IPCEventClientConfig = {}
): IPCEventClient<TEvents> {
  const { channelPrefix, transformToCamelCase = false } = config;

  return {
    on<K extends keyof TEvents & string>(
      event: K,
      callback: (data: TEvents[K]) => void
    ): Unsubscribe {
      if (!isEventApiAvailable()) {
        logger.warn('IPC event API not available', {
          event,
          channel: buildChannel(channelPrefix, event),
        });
        return () => {};
      }

      const channel = buildChannel(channelPrefix, event);

      const wrappedCallback = transformToCamelCase
        ? (data: unknown) =>
            callback(deepTransformKeysToCamel(data) as TEvents[K])
        : (data: unknown) => callback(data as TEvents[K]);

      return globalThis.window.kg.on(channel, wrappedCallback);
    },

    off<K extends keyof TEvents & string>(
      event: K,
      callback?: (data: TEvents[K]) => void
    ): void {
      if (!isEventApiAvailable()) return;

      const channel = buildChannel(channelPrefix, event);
      globalThis.window.kg.off(channel, callback as (arg?: unknown) => void);
    },

    removeAllListeners<K extends keyof TEvents & string>(event?: K): void {
      if (!isEventApiAvailable()) return;

      if (event) {
        const channel = buildChannel(channelPrefix, event);
        globalThis.window.kg.removeAllListeners(channel);
      } else {
        globalThis.window.kg.removeAllListeners();
      }
    },
  };
}
