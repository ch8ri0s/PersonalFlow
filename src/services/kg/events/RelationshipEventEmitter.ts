// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationshipEventEmitter - Lifecycle Hooks for Relationships
 *
 * Provides event-driven architecture for relationship operations:
 * - beforeCreate, afterCreate
 * - beforeUpdate, afterUpdate
 * - beforeDelete, afterDelete
 *
 * Enables reactive workflows such as:
 * - Updating entity timestamps when relationships change
 * - Logging relationship changes to observations
 * - Triggering AI enrichment on new relationships
 * - Cleanup operations on relationship deletion
 */

import { EventEmitter } from 'node:events';
import type { Relation } from '../RelationshipService.types';
import { logger } from '../../../utils/logger';

export type RelationshipEventType =
  | 'beforeCreate'
  | 'afterCreate'
  | 'beforeUpdate'
  | 'afterUpdate'
  | 'beforeDelete'
  | 'afterDelete';

export interface RelationshipEventPayload {
  relation: Relation;
  oldRelation?: Relation; // For update/delete events
  metadata?: Record<string, any>;
  userId?: string;
  timestamp: Date;
}

export type RelationshipEventHandler = (
  payload: RelationshipEventPayload
) => void | Promise<void>;

/**
 * Event emitter for relationship lifecycle hooks
 *
 * Usage:
 * ```typescript
 * const emitter = new RelationshipEventEmitter();
 *
 * // Register hook
 * emitter.on('afterCreate', async (payload) => {
 *   console.log('Relationship created:', payload.relation);
 *   // Update entity timestamps, log to observations, etc.
 * });
 *
 * // Emit event
 * await emitter.emit('afterCreate', {
 *   relation: newRelation,
 *   userId: 'user-123',
 *   timestamp: new Date()
 * });
 * ```
 */
export class RelationshipEventEmitter extends EventEmitter {
  constructor() {
    super();
    // Increase max listeners for production use
    this.setMaxListeners(50);
  }

  /**
   * Emit a relationship lifecycle event
   * Supports both sync and async handlers
   */
  async emitAsync(
    event: RelationshipEventType,
    payload: RelationshipEventPayload
  ): Promise<void> {
    // rawListeners() (not listeners()) is required: listeners() unwraps
    // once() registrations to their bare inner function, which loses the
    // self-removing wrapper EventEmitter builds. Invoking the wrapper
    // (returned by rawListeners()) directly still runs it exactly like
    // node's own emit() would — it removes itself before delegating to the
    // real handler — so once() stays one-shot under this hand-rolled
    // dispatch too.
    const listeners = this.rawListeners(event);

    // Execute all listeners (support both sync and async)
    const results = listeners.map((listener) => {
      try {
        const result = (listener as RelationshipEventHandler)(payload);
        return result instanceof Promise ? result : Promise.resolve();
      } catch (error) {
        logger.error(
          `Error in ${event} handler:`,
          error instanceof Error ? error : { error }
        );
        return Promise.reject(error);
      }
    });

    // Wait for all async handlers to complete
    const settled = await Promise.allSettled(results);
    for (const result of settled) {
      if (result.status === 'rejected') {
        logger.error(`Relationship ${event} handler rejected`, {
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
  on(event: RelationshipEventType, handler: RelationshipEventHandler): this {
    return super.on(event, handler);
  }

  /**
   * Register a one-time hook
   */
  once(event: RelationshipEventType, handler: RelationshipEventHandler): this {
    return super.once(event, handler);
  }

  /**
   * Remove a specific handler
   */
  off(event: RelationshipEventType, handler: RelationshipEventHandler): this {
    return super.off(event, handler);
  }

  /**
   * Remove all handlers for an event
   */
  removeAllListeners(event?: RelationshipEventType): this {
    return super.removeAllListeners(event);
  }

  /**
   * Get all registered event types
   */
  getRegisteredEvents(): RelationshipEventType[] {
    return this.eventNames() as RelationshipEventType[];
  }

  /**
   * Get count of handlers for a specific event
   */
  getHandlerCount(event: RelationshipEventType): number {
    return this.listenerCount(event);
  }
}

/**
 * Common relationship lifecycle hooks
 */
export class CommonRelationshipHooks {
  /**
   * Update entity timestamps when relationships change
   */
  static updateEntityTimestamps(db: any): RelationshipEventHandler {
    return async (payload: RelationshipEventPayload) => {
      const { relation } = payload;
      const now = new Date().toISOString();

      // Update both entities' updated_at timestamp
      const stmt = db.prepare(`
        UPDATE entities
        SET updated_at = ?
        WHERE id IN (?, ?) AND is_current = 1
      `);

      stmt.run(now, relation.from_entity_id, relation.to_entity_id);
    };
  }

  /**
   * Log relationship changes to observations table
   */
  static logToObservations(db: any): RelationshipEventHandler {
    return async (payload: RelationshipEventPayload) => {
      const { relation, oldRelation, userId, timestamp } = payload;

      const observationData: any = {
        relation_id: relation.id,
        relation_type: relation.relation_type,
        from_entity_id: relation.from_entity_id,
        to_entity_id: relation.to_entity_id,
      };

      if (oldRelation) {
        observationData.changes = {
          old_properties: oldRelation.properties,
          new_properties: relation.properties,
        };
      }

      // Create observation for the from_entity
      const stmt = db.prepare(`
        INSERT INTO observations (
          id, entity_id, observed_at, observer_type,
          observation_type, data, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      const uuid = () =>
        'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replaceAll(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });

      stmt.run(
        uuid(),
        relation.from_entity_id,
        timestamp.toISOString(),
        userId ? 'user' : 'system',
        'relationship_changed',
        JSON.stringify(observationData),
        timestamp.toISOString()
      );
    };
  }

  /**
   * Cleanup orphaned entities when relationships are deleted
   */
  static cleanupOrphanedEntities(db: any): RelationshipEventHandler {
    return async (payload: RelationshipEventPayload) => {
      const { relation } = payload;

      // Check if to_entity has any remaining relationships
      const checkStmt = db.prepare(`
        SELECT COUNT(*) as count
        FROM relations
        WHERE (from_entity_id = ? OR to_entity_id = ?)
          AND is_current = 1
          AND deleted_at IS NULL
      `);

      const result = checkStmt.get(
        relation.to_entity_id,
        relation.to_entity_id
      ) as { count: number };

      // If no relationships remain and entity is a "contact method" type, consider deleting
      if (result.count === 0) {
        const entityStmt = db.prepare('SELECT type FROM entities WHERE id = ?');
        const entity = entityStmt.get(relation.to_entity_id) as {
          type: string;
        } | null;

        // Only auto-delete contact method entities (Email, Phone, MeetingID)
        if (entity && ['Email', 'Phone', 'MeetingID'].includes(entity.type)) {
          logger.info(
            `Orphaned ${entity.type} detected: ${relation.to_entity_id}. Consider cleanup.`
          );
          // NOTE: Don't auto-delete here, just log. Implement explicit cleanup API.
        }
      }
    };
  }

  /**
   * Validate relationship consistency after creation
   */
  static validateConsistency(db: any): RelationshipEventHandler {
    return async (payload: RelationshipEventPayload) => {
      const { relation } = payload;

      // For works_at: Ensure only one current employment
      if (
        relation.relation_type === 'works_at' &&
        relation.properties?.is_current
      ) {
        const stmt = db.prepare(`
          SELECT COUNT(*) as count
          FROM relations
          WHERE from_entity_id = ?
            AND relation_type = 'works_at'
            AND json_extract(properties, '$.is_current') = true
            AND is_current = 1
            AND deleted_at IS NULL
            AND id != ?
        `);

        const result = stmt.get(relation.from_entity_id, relation.id) as {
          count: number;
        };

        if (result.count > 0) {
          logger.warn(
            `Warning: Contact ${relation.from_entity_id} has multiple current employments`
          );
        }
      }

      // For has_email: Ensure only one primary email
      if (
        relation.relation_type === 'has_email' &&
        relation.properties?.is_primary
      ) {
        const stmt = db.prepare(`
          SELECT COUNT(*) as count
          FROM relations
          WHERE from_entity_id = ?
            AND relation_type = 'has_email'
            AND json_extract(properties, '$.is_primary') = true
            AND is_current = 1
            AND deleted_at IS NULL
            AND id != ?
        `);

        const result = stmt.get(relation.from_entity_id, relation.id) as {
          count: number;
        };

        if (result.count > 0) {
          logger.warn(
            `Warning: Contact ${relation.from_entity_id} has multiple primary emails`
          );
        }
      }
    };
  }
}
