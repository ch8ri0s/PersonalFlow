// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityEventEmitter — Lifecycle event bus for entity CRUD operations.
 *
 * Story 45.1 of Epic 45 (Semantic Embedding Substrate + Dedup MVP).
 * Extends BaseTypedEventEmitter with entity-specific event types + payload.
 *
 * Events fire AFTER successful SQL commit. Handlers are isolated:
 * one handler's error or rejected promise does NOT prevent other
 * handlers from running on the same event.
 *
 * Consumers subscribe via EntityServiceFacade.onEntityEvent(event, handler).
 */

import type { Entity } from '../EntityService.types';
import {
  BaseTypedEventEmitter,
  type TypedEventHandler,
} from './BaseTypedEventEmitter';

export type EntityEventType = 'created' | 'updated' | 'deleted';

export interface EntityEventPayload {
  entity: Entity;
  oldEntity?: Entity; // Required for 'updated', present where meaningful for 'deleted'
  metadata?: Record<string, any>;
  userId?: string;
  timestamp: Date;
}

export type EntityEventHandler = TypedEventHandler<EntityEventPayload>;

export class EntityEventEmitter extends BaseTypedEventEmitter<
  EntityEventType,
  EntityEventPayload
> {
  constructor() {
    super('entity');
  }
}
