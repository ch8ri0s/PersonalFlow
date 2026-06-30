// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityReadService - Entity Read Operations
 *
 * Responsibilities:
 * - Entity retrieval by ID
 * - Entity existence checks
 * - Entity with relations retrieval
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity, EntityWithRelations } from '../../../types/kg';
import type { Relation } from '../RelationshipService.types';
import type { EntityCacheService } from '../cache/EntityCacheService';

export class EntityReadService extends BaseServiceDB {
  constructor(
    db: IDatabaseAccess,
    private cacheService?: EntityCacheService
  ) {
    super('EntityReadService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Get entity by ID
   */
  async getById(id: string): Promise<ServiceResult<Entity | null>> {
    return safeExecute(
      async () => {
        // Check cache
        if (this.cacheService) {
          const cached = this.cacheService.getFromCache(id);
          if (cached) return cached as any;
        }

        // Query database
        const rows = this.executeQuery<Entity>(
          `SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL`,
          [id]
        );

        if (!rows || rows.length === 0) return null;

        const entity = rows[0];
        if (typeof entity.properties === 'string') {
          entity.properties = JSON.parse(entity.properties as string);
        }

        // Cache
        if (this.cacheService) {
          this.cacheService.setInCache(id, entity as any);
        }

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'getById',
      }
    );
  }

  /**
   * Check if entity exists
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        // Check cache
        if (this.cacheService) {
          const cached = this.cacheService.getFromCache(id);
          if (cached) return true;
        }

        const rows = this.executeQuery<{ count: number }>(
          `SELECT COUNT(*) as count FROM entities WHERE id = ? AND deleted_at IS NULL`,
          [id]
        );

        return rows && rows.length > 0 && rows[0].count > 0;
      },
      {
        service: this.serviceName,
        operation: 'exists',
      }
    );
  }

  /**
   * Get entity with relations
   */
  async getWithRelations(
    id: string
  ): Promise<ServiceResult<EntityWithRelations>> {
    return safeExecute(
      async () => {
        const entityResult = await this.getById(id);
        if (!entityResult.success || !entityResult.data) {
          throw new Error(`Entity ${id} not found`);
        }

        const relationRows = this.executeQuery<Relation>(
          `SELECT * FROM relations
           WHERE (from_entity_id = ? OR to_entity_id = ?)
             AND deleted_at IS NULL`,
          [id, id]
        );

        const relations = relationRows.map((rel: Relation) => ({
          ...rel,
          properties:
            typeof rel.properties === 'string'
              ? JSON.parse(rel.properties as string)
              : rel.properties,
        }));

        return {
          entity: entityResult.data,
          relations,
        };
      },
      {
        service: this.serviceName,
        operation: 'getWithRelations',
      }
    );
  }
}
