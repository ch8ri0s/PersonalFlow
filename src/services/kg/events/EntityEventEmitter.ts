// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityEventEmitter — Lifecycle event bus for entity CRUD operations.
 *
 * Mirror of RelationshipEventEmitter (src/services/kg/events/RelationshipEventEmitter.ts).
 * Story 45.1 of Epic 45 (Semantic Embedding Substrate + Dedup MVP).
 *
 * Events fire AFTER successful SQL commit. Handlers are isolated:
 * one handler's error or rejected promise does NOT prevent other
 * handlers from running on the same event.
 *
 * Consumers subscribe via EntityServiceFacade.onEntityEvent(event, handler).
 */

import { EventEmitter } from 'events';
import type { Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';

export type EntityEventType = 'created' | 'updated' | 'deleted';

export interface EntityEventPayload {
  entity: Entity;
  oldEntity?: Entity; // Required for 'updated', present where meaningful for 'deleted'
  metadata?: Record<string, any>;
  userId?: string;
  timestamp: Date;
}

export type EntityEventHandler = (
  payload: EntityEventPayload
) => void | Promise<void>;

export class EntityEventEmitter extends EventEmitter {
  constructor() {
    super();
    // Increase max listeners for production use (matches RelationshipEventEmitter).
    this.setMaxListeners(50);
  }

  /**
   * Emit an entity lifecycle event. Supports both sync and async handlers.
   * Errors thrown by one handler do NOT prevent other handlers from running.
   */
  async emitAsync(
    event: EntityEventType,
    payload: EntityEventPayload
  ): Promise<void> {
    const listeners = this.listeners(event);

    const results = listeners.map((listener) => {
      try {
        const result = (listener as EntityEventHandler)(payload);
        return result instanceof Promise ? result : Promise.resolve();
      } catch (error) {
        logger.error(
          `Error in entity ${event} handler:`,
          error instanceof Error ? error : { error }
        );
        return Promise.reject(error);
      }
    });

    const settled = await Promise.allSettled(results);
    for (const result of settled) {
      if (result.status === 'rejected') {
        logger.error(`Entity ${event} handler rejected`, {
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    }
  }

  /**
   * Register a hook for a specific event
   */
  on(event: EntityEventType, handler: EntityEventHandler): this {
    return super.on(event, handler);
  }

  /**
   * Register a one-time hook
   */
  once(event: EntityEventType, handler: EntityEventHandler): this {
    return super.once(event, handler);
  }

  /**
   * Remove a specific handler
   */
  off(event: EntityEventType, handler: EntityEventHandler): this {
    return super.off(event, handler);
  }

  /**
   * Remove all handlers for an event
   */
  removeAllListeners(event?: EntityEventType): this {
    return super.removeAllListeners(event);
  }

  /**
   * Get all registered event types
   */
  getRegisteredEvents(): EntityEventType[] {
    return this.eventNames() as EntityEventType[];
  }

  /**
   * Get count of handlers for a specific event
   */
  getHandlerCount(event: EntityEventType): number {
    return this.listenerCount(event);
  }
}
