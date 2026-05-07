// SPDX-License-Identifier: EUPL-1.2
/**
 * BaseTypedEventEmitter — generic typed wrapper around Node EventEmitter.
 *
 * Provides:
 * - Typed event-type and payload via generics
 * - emitAsync() with Promise.allSettled handler isolation
 *   (one handler's error or rejected promise does NOT prevent others from running)
 * - Typed on/once/off/removeAllListeners overrides
 * - Introspection helpers (getRegisteredEvents, getHandlerCount)
 *
 * Concrete subclasses (e.g., EntityEventEmitter) parameterize the event type
 * and payload, and pass a `logPrefix` so error logs identify which subsystem
 * the handler error came from.
 */

import { EventEmitter } from 'node:events';
import { logger } from '../../../utils/logger';

export type TypedEventHandler<TPayload> = (
  payload: TPayload
) => void | Promise<void>;

export abstract class BaseTypedEventEmitter<
  TEventType extends string,
  TPayload,
> extends EventEmitter {
  private readonly logPrefix: string;

  /**
   * @param logPrefix Subsystem name used in error log messages (e.g., "entity", "relationship").
   * @param maxListeners Defaults to 50 for production-friendly capacity.
   */
  constructor(logPrefix: string, maxListeners = 50) {
    super();
    this.logPrefix = logPrefix;
    this.setMaxListeners(maxListeners);
  }

  /**
   * Emit a typed event. Supports both sync and async handlers.
   * Errors thrown or promises rejected by one handler do NOT prevent
   * other handlers from running.
   */
  async emitAsync(event: TEventType, payload: TPayload): Promise<void> {
    const listeners = this.listeners(event);

    const results = listeners.map((listener) => {
      try {
        const result = (listener as TypedEventHandler<TPayload>)(payload);
        return result instanceof Promise ? result : Promise.resolve();
      } catch (error) {
        logger.error(
          `Error in ${this.logPrefix} ${event} handler:`,
          error instanceof Error ? error : { error }
        );
        return Promise.reject(error);
      }
    });

    const settled = await Promise.allSettled(results);
    for (const result of settled) {
      if (result.status === 'rejected') {
        logger.error(`${this.capitalizedPrefix()} ${event} handler rejected`, {
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    }
  }

  on(event: TEventType, handler: TypedEventHandler<TPayload>): this {
    return super.on(event, handler);
  }

  once(event: TEventType, handler: TypedEventHandler<TPayload>): this {
    return super.once(event, handler);
  }

  off(event: TEventType, handler: TypedEventHandler<TPayload>): this {
    return super.off(event, handler);
  }

  removeAllListeners(event?: TEventType): this {
    return super.removeAllListeners(event);
  }

  getRegisteredEvents(): TEventType[] {
    return this.eventNames() as TEventType[];
  }

  getHandlerCount(event: TEventType): number {
    return this.listenerCount(event);
  }

  private capitalizedPrefix(): string {
    if (!this.logPrefix) return '';
    return this.logPrefix.charAt(0).toUpperCase() + this.logPrefix.slice(1);
  }
}
