// SPDX-License-Identifier: EUPL-1.2
/**
 * PathBookmarkService
 *
 * Service for managing saved relationship paths (bookmarks)
 * Story 3-9: Save Relationship Paths
 *
 * Follows PersonalFlow architecture patterns:
 * - Knowledge Graph entity storage
 * - Relations for linking to endpoint entities
 * - Backend snake_case conventions
 */

import type {
  SavedPath,
  SavedPathSummary,
  SavedPathProperties,
  PathValidationResult,
} from '../../types/domain/savedPath';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { Entity } from '../../types/kg/entity.types';
import { logger } from '../../utils/logger';

/**
 * Bridge for the KG Entity timestamps — `created_at` / `updated_at` are
 * declared optional on the type (Phase 4 A1.1) for forward compatibility
 * with synthetic entities, but production rows from the repository always
 * populate them. Falls back to "now" if missing.
 */
function entityTimestamps(entity: Entity): {
  createdAt: string;
  updatedAt: string;
} {
  const now = new Date().toISOString();
  return {
    createdAt: entity.created_at ?? now,
    updatedAt: entity.updated_at ?? now,
  };
}

/**
 * Interface for EntityService dependency
 */
interface IEntityService {
  createEntity(
    type: string,
    data: Record<string, any>
  ): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  updateEntity(
    id: string,
    updates: Record<string, any>
  ): Promise<ServiceResult<Entity>>;
  deleteEntity(id: string): Promise<ServiceResult<{ deleted: boolean }>>;
  queryEntities(
    filter: { type: string },
    options?: { order_by?: string; order_direction?: string }
  ): Promise<ServiceResult<{ entities: Entity[]; total: number }>>;
  exists(id: string): Promise<boolean>;
  batchGet(ids: string[]): Promise<ServiceResult<Entity[]>>;
}

/**
 * Interface for RelationshipService dependency
 */
interface IRelationshipService {
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, any>;
  }): Promise<ServiceResult<Record<string, unknown>>>;
  deleteRelation(
    relationId: string
  ): Promise<ServiceResult<Record<string, unknown>>>;
  getRelationsByEntity(
    entityId: string,
    options?: { direction?: string }
  ): Promise<ServiceResult<any[]>>;
}

export class PathBookmarkService {
  private entityService: IEntityService;
  private relationshipService: IRelationshipService;

  constructor(
    entityService: IEntityService,
    relationshipService: IRelationshipService
  ) {
    this.entityService = entityService;
    this.relationshipService = relationshipService;
  }

  /** Safely parse JSON, returning undefined on failure */
  private safeJsonParse(json: string | undefined | null): any {
    if (!json) return undefined;
    try {
      return JSON.parse(json);
    } catch {
      logger.warn('Failed to parse JSON in saved path', {
        json: json.substring(0, 100),
      });
      return undefined;
    }
  }

  /**
   * Save a relationship path as a bookmark
   *
   * @param path Array of entity IDs in order
   * @param name Optional user-provided name
   * @param notes Optional notes about the path
   */
  async savePath(
    path: string[],
    name?: string,
    notes?: string
  ): Promise<ServiceResult<SavedPath>> {
    // Validate minimum path length
    if (path.length < 2) {
      return {
        success: false,
        error: 'Path must contain at least 2 entities',
      };
    }

    try {
      // Validate all entities exist
      const entitiesResult = await this.entityService.batchGet(path);
      if (!entitiesResult.success || !entitiesResult.data) {
        return {
          success: false,
          error: 'Failed to validate path entities',
        };
      }

      const existingEntities = entitiesResult.data;
      const existingIds = new Set(existingEntities.map((e) => e.id));
      const missingIds = path.filter((id) => !existingIds.has(id));

      if (missingIds.length > 0) {
        return {
          success: false,
          error: `Entities not found: ${missingIds.join(', ')}`,
        };
      }

      // Get start and end entities for display
      const startEntity = existingEntities.find((e) => e.id === path[0]);
      const endEntity = existingEntities.find(
        (e) => e.id === path[path.length - 1]
      );

      if (!startEntity || !endEntity) {
        return {
          success: false,
          error: 'Failed to resolve start/end entities',
        };
      }

      // Create SavedPath entity
      const properties: SavedPathProperties = {
        path_json: JSON.stringify(path),
        start_entity_id: path[0],
        end_entity_id: path[path.length - 1],
        saved_at: new Date().toISOString(),
        is_valid: true,
        name,
        notes,
      };

      const createResult = await this.entityService.createEntity(
        'SavedPath',
        properties
      );

      if (!createResult.success || !createResult.data) {
        return {
          success: false,
          error: createResult.error || 'Failed to create saved path',
        };
      }

      const savedPathEntity = createResult.data;

      // Create relations to start and end entities for graph traversal
      await this.relationshipService.createRelation({
        from: savedPathEntity.id,
        to: path[0],
        type: 'path_starts_at',
        properties: { created_at: new Date().toISOString() },
      });

      await this.relationshipService.createRelation({
        from: savedPathEntity.id,
        to: path[path.length - 1],
        type: 'path_ends_at',
        properties: { created_at: new Date().toISOString() },
      });

      // Transform to frontend format
      const savedPath: SavedPath = {
        id: savedPathEntity.id,
        name,
        path,
        pathLength: path.length - 1, // Number of hops
        startEntity: {
          id: startEntity.id,
          type: startEntity.type,
          name: startEntity.name || 'Unknown',
        },
        endEntity: {
          id: endEntity.id,
          type: endEntity.type,
          name: endEntity.name || 'Unknown',
        },
        savedAt: properties.saved_at,
        notes,
        isValid: true,
        ...entityTimestamps(savedPathEntity),
      };

      logger.info('Saved path created', {
        pathId: savedPath.id,
        pathLength: savedPath.pathLength,
      });

      return { success: true, data: savedPath };
    } catch (error) {
      logger.error('Failed to save path', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to save path',
      };
    }
  }

  /**
   * Get all saved paths (summary list)
   */
  // eslint-disable-next-line sonarjs/cognitive-complexity, complexity
  async getSavedPaths(): Promise<ServiceResult<SavedPathSummary[]>> {
    try {
      const queryResult = await this.entityService.queryEntities(
        { type: 'SavedPath' },
        { order_by: 'created_at', order_direction: 'DESC' }
      );

      if (!queryResult.success || !queryResult.data) {
        return { success: true, data: [] };
      }

      const pathEntities = queryResult.data.entities;
      if (pathEntities.length === 0) {
        return { success: true, data: [] };
      }

      // Collect all endpoint entity IDs for batch fetch
      const endpointIds = new Set<string>();
      for (const entity of pathEntities) {
        const props = entity.properties as SavedPathProperties;
        if (props?.start_entity_id) endpointIds.add(props.start_entity_id);
        if (props?.end_entity_id) endpointIds.add(props.end_entity_id);
      }

      // Batch fetch endpoint entities
      const endpointEntities = new Map<string, Entity>();
      if (endpointIds.size > 0) {
        const batchResult = await this.entityService.batchGet(
          Array.from(endpointIds)
        );
        if (batchResult.success && batchResult.data) {
          for (const entity of batchResult.data) {
            endpointEntities.set(entity.id, entity);
          }
        }
      }

      // Transform to summaries (gracefully skip corrupted entries)
      const summaries: SavedPathSummary[] = [];
      for (const entity of pathEntities) {
        try {
          const props = entity.properties as SavedPathProperties;
          const path = JSON.parse(props.path_json || '[]');
          const startEntity = endpointEntities.get(props.start_entity_id);
          const endEntity = endpointEntities.get(props.end_entity_id);

          summaries.push({
            id: entity.id,
            name: props.name,
            pathLength: path.length - 1,
            startEntityName: startEntity?.name || 'Unknown',
            startEntityType: startEntity?.type || 'Unknown',
            endEntityName: endEntity?.name || 'Unknown',
            endEntityType: endEntity?.type || 'Unknown',
            savedAt: props.saved_at,
            isValid: props.is_valid ?? true,
          });
        } catch (parseError) {
          logger.warn('Skipping corrupted saved path', {
            pathId: entity.id,
            error:
              parseError instanceof Error
                ? parseError.message
                : String(parseError),
          });
        }
      }

      return { success: true, data: summaries };
    } catch (error) {
      logger.error('Failed to get saved paths', { error });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get saved paths',
      };
    }
  }

  /**
   * Get a specific saved path with full details
   */
  // eslint-disable-next-line complexity
  async getSavedPath(pathId: string): Promise<ServiceResult<SavedPath>> {
    try {
      const entityResult = await this.entityService.getEntity(pathId);

      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'Saved path not found',
        };
      }

      const entity = entityResult.data;
      const props = entity.properties as SavedPathProperties;

      if (!props?.path_json) {
        return {
          success: false,
          error: 'Invalid saved path data',
        };
      }

      let path: string[];
      try {
        path = JSON.parse(props.path_json);
      } catch {
        return {
          success: false,
          error: 'Corrupted path data',
        };
      }

      // Fetch all entities in the path
      const entitiesResult = await this.entityService.batchGet(path);
      if (!entitiesResult.success || !entitiesResult.data) {
        return {
          success: false,
          error: 'Failed to load path entities',
        };
      }

      const entityMap = new Map<string, Entity>();
      for (const e of entitiesResult.data) {
        entityMap.set(e.id, e);
      }

      const startEntity = entityMap.get(props.start_entity_id);
      const endEntity = entityMap.get(props.end_entity_id);

      if (!startEntity || !endEntity) {
        return {
          success: false,
          error: 'Path endpoint entities not found',
        };
      }

      const savedPath: SavedPath = {
        id: entity.id,
        name: props.name,
        path,
        pathLength: path.length - 1,
        startEntity: {
          id: startEntity.id,
          type: startEntity.type,
          name: startEntity.name || 'Unknown',
        },
        endEntity: {
          id: endEntity.id,
          type: endEntity.type,
          name: endEntity.name || 'Unknown',
        },
        savedAt: props.saved_at,
        notes: props.notes,
        isValid: props.is_valid ?? true,
        brokenEntityIds: this.safeJsonParse(props.broken_entity_ids_json),
        ...entityTimestamps(entity),
      };

      return { success: true, data: savedPath };
    } catch (error) {
      logger.error('Failed to get saved path', { error, pathId });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get saved path',
      };
    }
  }

  /**
   * Delete a saved path
   */
  async deleteSavedPath(pathId: string): Promise<ServiceResult<void>> {
    try {
      // Verify path exists
      const entityResult = await this.entityService.getEntity(pathId);
      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'Saved path not found',
        };
      }

      // Delete the entity (relations cascade automatically in KG)
      const deleteResult = await this.entityService.deleteEntity(pathId);

      if (!deleteResult.success) {
        return {
          success: false,
          error: deleteResult.error || 'Failed to delete saved path',
        };
      }

      logger.info('Saved path deleted', { pathId });
      return { success: true };
    } catch (error) {
      logger.error('Failed to delete saved path', { error, pathId });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to delete saved path',
      };
    }
  }

  /**
   * Validate a saved path (check if all entities still exist)
   */
  async validatePath(
    pathId: string
  ): Promise<ServiceResult<PathValidationResult>> {
    try {
      const entityResult = await this.entityService.getEntity(pathId);

      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'Saved path not found',
        };
      }

      const entity = entityResult.data;
      const props = entity.properties as SavedPathProperties;

      let path: string[];
      try {
        path = JSON.parse(props.path_json || '[]');
      } catch {
        return {
          success: false,
          error: 'Corrupted path data',
        };
      }

      // Check which entities still exist
      const entitiesResult = await this.entityService.batchGet(path);
      const existingIds = new Set(
        entitiesResult.success && entitiesResult.data
          ? entitiesResult.data.map((e) => e.id)
          : []
      );

      const brokenEntityIds = path.filter((id) => !existingIds.has(id));
      const isValid = brokenEntityIds.length === 0;

      // Update path if validity changed
      if (isValid !== props.is_valid) {
        await this.entityService.updateEntity(pathId, {
          is_valid: isValid,
          broken_entity_ids_json: isValid
            ? null
            : JSON.stringify(brokenEntityIds),
        });
      }

      const result: PathValidationResult = {
        isValid,
        brokenEntityIds,
        totalEntities: path.length,
        validEntities: existingIds.size,
      };

      return { success: true, data: result };
    } catch (error) {
      logger.error('Failed to validate path', { error, pathId });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to validate path',
      };
    }
  }

  /**
   * Update a saved path (name/notes only)
   */
  async updateSavedPath(
    pathId: string,
    updates: { name?: string; notes?: string }
  ): Promise<ServiceResult<SavedPath>> {
    try {
      // Verify path exists
      const entityResult = await this.entityService.getEntity(pathId);
      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'Saved path not found',
        };
      }

      // Update the entity
      const updateResult = await this.entityService.updateEntity(
        pathId,
        updates
      );

      if (!updateResult.success) {
        return {
          success: false,
          error: updateResult.error || 'Failed to update saved path',
        };
      }

      // Return the updated path
      return this.getSavedPath(pathId);
    } catch (error) {
      logger.error('Failed to update saved path', { error, pathId });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to update saved path',
      };
    }
  }
}
