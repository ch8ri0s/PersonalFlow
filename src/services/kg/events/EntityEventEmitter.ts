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

import { BaseTypedEventEmitter } from './BaseTypedEventEmitter';
import type {
  EntityEventType,
  EntityEventPayload,
  EntityEventHandler,
} from '../EntityService.types';

// EntityEventType / EntityEventPayload / EntityEventHandler are defined in
// EntityService.types (so the EntityService contract can reference them without
// importing this module) and re-exported here for backward compatibility.
export type { EntityEventType, EntityEventPayload, EntityEventHandler };

export class EntityEventEmitter extends BaseTypedEventEmitter<
  EntityEventType,
  EntityEventPayload
> {
  constructor() {
    super('entity');
  }
}
