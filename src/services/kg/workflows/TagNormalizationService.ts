// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Normalization Service
 *
 * Promotes string-array tags stored in entity properties to proper Tag entities
 * with `tagged_with` graph edges. Handles:
 * - Batch normalization of all entities (migration runtime)
 * - Single-entity normalization (on-demand after tag update)
 * - Migration of legacy `has_tag` relations to `tagged_with`
 * - Idempotent, case-insensitive tag matching
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import { generateTagColor, sanitizeTagList } from '../utils/tagUtils';
import { logger } from '../../../utils/logger';

const DEFAULT_BATCH_SIZE = 50;

export interface NormalizationStats {
  entities_processed: number;
  tags_created: number;
  relations_created: number;
  tags_cleaned: number;
}

/** Minimal interface for EntityService dependency (avoids circular imports) */
export interface TagEntityServiceLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  getEntitiesByType(type: string): Promise<ServiceResult<Entity[]>>;
  createEntity(options: {
    type: string;
    data: Record<string, unknown>;
    userId?: string;
  }): Promise<ServiceResult<Entity>>;
  updateEntity(
    id: string,
    updates: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
}

/** Minimal interface for RelationshipService dependency */
export interface TagRelationshipServiceLike {
  queryRelations(options: Record<string, unknown>): Promise<
    ServiceResult<
      Array<{
        id: string;
        from_entity_id: string;
        to_entity_id: string;
        relation_type: string;
        properties?: Record<string, unknown>;
      }>
    >
  >;
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties: Record<string, unknown>;
    userId?: string;
  }): Promise<ServiceResult<unknown>>;
  deleteRelation(id: string): Promise<ServiceResult<unknown>>;
}

interface EntityRow {
  id: string;
  type: string;
  name: string;
  properties: string;
}

export class TagNormalizationService extends BaseService {
  private readonly entityService: TagEntityServiceLike;
  private readonly relationshipService: TagRelationshipServiceLike;
  private tagCache: Map<string, Entity> | null = null;

  constructor(
    db: IDatabaseAccess,
    entityService: TagEntityServiceLike,
    relationshipService: TagRelationshipServiceLike
  ) {
    super('TagNormalizationService', db as any);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Load all Tag entities into the in-memory cache (keyed by lowercase name).
   * Called once per operation batch to avoid repeated full-table scans.
   */
  private async loadTagCache(): Promise<void> {
    const result = await this.entityService.getEntitiesByType('Tag');
    this.tagCache = new Map();
    if (result.success && result.data) {
      for (const t of result.data) {
        const key = (t.properties?.name || t.name || '').toLowerCase().trim();
        if (key) this.tagCache.set(key, t);
      }
    }
  }

  /**
   * Find an existing Tag entity by name (case-insensitive) or create a new one.
   * Preserves original color if Tag already exists (AC #15).
   * Returns both the entity and whether it was newly created.
   */
  async findOrCreateTag(
    tagName: string,
    userId?: string
  ): Promise<{ entity: Entity; created: boolean }> {
    if (!this.tagCache) {
      await this.loadTagCache();
    }

    const lowerName = tagName.toLowerCase().trim();
    const cached = this.tagCache!.get(lowerName);
    if (cached) return { entity: cached, created: false };

    const color = generateTagColor(tagName);
    const createResult = await this.entityService.createEntity({
      type: 'Tag',
      data: { name: tagName, color },
      userId,
    });

    if (!createResult.success || !createResult.data) {
      throw new Error(
        `Failed to create Tag entity for "${tagName}": ${createResult.error}`
      );
    }

    // Add to cache so subsequent calls in the same batch reuse it
    this.tagCache!.set(lowerName, createResult.data);
    return { entity: createResult.data, created: true };
  }

  /**
   * Check if a tagged_with relation already exists between entity and tag.
   */
  private async hasTaggedWithRelation(
    entityId: string,
    tagEntityId: string
  ): Promise<boolean> {
    const result = await this.relationshipService.queryRelations({
      from_entity_id: entityId,
      to_entity_id: tagEntityId,
      relation_type: 'tagged_with',
      is_current: true,
    });
    return !!(result.success && result.data && result.data.length > 0);
  }

  /**
   * Create a tagged_with relation if one doesn't already exist.
   * Returns true if a new relation was created.
   */
  private async ensureTaggedWithRelation(
    entityId: string,
    tagEntityId: string,
    userId?: string
  ): Promise<boolean> {
    const exists = await this.hasTaggedWithRelation(entityId, tagEntityId);
    if (exists) return false;

    const result = await this.relationshipService.createRelation({
      from: entityId,
      to: tagEntityId,
      type: 'tagged_with',
      properties: {},
      userId,
    });
    return !!result.success;
  }

  /**
   * Normalize tags for a single entity.
   * - Sanitizes properties.tags
   * - Creates Tag entities for each tag
   * - Creates tagged_with relations (idempotent)
   * - Retires (soft-deletes) ACTIVE tagged_with relations whose tag is no
   *   longer present in properties.tags — keeps the graph layer in sync
   *   with the stored tag list on remove/set operations, not just add.
   */
  async normalizeEntityTags(
    entityId: string,
    userId?: string
  ): Promise<{
    tags_created: number;
    relations_created: number;
    relations_retired: number;
  }> {
    const entityResult = await this.entityService.getEntity(entityId);
    if (!entityResult.success || !entityResult.data) {
      throw new Error(`Entity not found: ${entityId}`);
    }

    // No early return on an empty tag list: an entity whose tags were all
    // removed still needs its stale tagged_with relations retired below.
    const rawTags: string[] = entityResult.data.properties?.tags || [];
    const cleanedTags = sanitizeTagList(rawTags);

    // Update properties.tags with cleaned list if different
    if (JSON.stringify(rawTags) !== JSON.stringify(cleanedTags)) {
      await this.entityService.updateEntity(entityId, { tags: cleanedTags });
    }

    let tagsCreated = 0;
    let relationsCreated = 0;
    const desiredTagEntityIds = new Set<string>();

    for (const tagName of cleanedTags) {
      const { entity: tagEntity, created: tagIsNew } =
        await this.findOrCreateTag(tagName, userId);
      if (tagIsNew) tagsCreated++;
      desiredTagEntityIds.add(tagEntity.id);
      const relationCreated = await this.ensureTaggedWithRelation(
        entityId,
        tagEntity.id,
        userId
      );
      if (relationCreated) relationsCreated++;
    }

    const relationsRetired = await this.retireStaleTaggedWithRelations(
      entityId,
      desiredTagEntityIds
    );

    return {
      tags_created: tagsCreated,
      relations_created: relationsCreated,
      relations_retired: relationsRetired,
    };
  }

  /**
   * Soft-delete ACTIVE tagged_with relations pointing at Tag entities that
   * are no longer desired. deleteRelation performs the canonical soft delete
   * (is_current=0 + deleted_at + valid_to written atomically), which frees
   * the partial unique-active index slot on (from, to, type) — re-adding the
   * same tag later creates a fresh active relation without a conflict.
   * Returns the number of relations retired.
   */
  private async retireStaleTaggedWithRelations(
    entityId: string,
    desiredTagEntityIds: Set<string>
  ): Promise<number> {
    const activeResult = await this.relationshipService.queryRelations({
      from_entity_id: entityId,
      relation_type: 'tagged_with',
      is_current: true,
    });
    if (!activeResult.success || !activeResult.data) {
      return 0;
    }

    let retired = 0;
    for (const relation of activeResult.data) {
      if (desiredTagEntityIds.has(relation.to_entity_id)) continue;
      const deleteResult = await this.relationshipService.deleteRelation(
        relation.id
      );
      if (deleteResult.success) {
        retired++;
      } else {
        logger.warn('Failed to retire stale tagged_with relation', {
          entityId,
          relationId: relation.id,
          tagEntityId: relation.to_entity_id,
          error: deleteResult.error,
        });
      }
    }
    return retired;
  }

  /**
   * Fetch a batch of entities with tags from the database.
   */
  private fetchEntityBatch(batchSize: number, offset: number): EntityRow[] {
    // Single-hop canonical prepare (LRU-cached) — no raw better-sqlite3 handle.
    // Kept synchronous via prepare().all() so callers stay synchronous.
    const idb = this.db as IDatabaseAccess;
    if (!idb?.prepare) {
      throw new Error('Database not available');
    }

    return idb
      .prepare(
        `SELECT id, type, name, properties
         FROM entities
         WHERE type IN ('Contact', 'Company')
           AND is_current = 1
           AND json_extract(properties, '$.tags') IS NOT NULL
           AND json_array_length(json_extract(properties, '$.tags')) > 0
         ORDER BY id
         LIMIT ? OFFSET ?`
      )
      .all(batchSize, offset) as EntityRow[];
  }

  /**
   * Process a single entity row for tag normalization.
   */
  private async processEntityRow(
    row: EntityRow,
    stats: NormalizationStats,
    userId?: string
  ): Promise<void> {
    const props =
      typeof row.properties === 'string'
        ? JSON.parse(row.properties)
        : row.properties;
    const rawTags: string[] = props?.tags || [];
    if (rawTags.length === 0) return;

    const cleanedTags = sanitizeTagList(rawTags);

    if (JSON.stringify(rawTags) !== JSON.stringify(cleanedTags)) {
      await this.entityService.updateEntity(row.id, { tags: cleanedTags });
      stats.tags_cleaned++;
    }

    for (const tagName of cleanedTags) {
      const { entity: tagEntity, created: tagIsNew } =
        await this.findOrCreateTag(tagName, userId);
      if (tagIsNew) stats.tags_created++;
      const relationCreated = await this.ensureTaggedWithRelation(
        row.id,
        tagEntity.id,
        userId
      );
      if (relationCreated) stats.relations_created++;
    }

    stats.entities_processed++;
  }

  /**
   * Normalize tags across ALL Contact and Company entities in the database.
   * Processes in batches for memory efficiency.
   */
  async normalizeAllTags(options?: {
    batch_size?: number;
    userId?: string;
  }): Promise<NormalizationStats> {
    const batchSize = options?.batch_size || DEFAULT_BATCH_SIZE;
    const userId = options?.userId;

    // Pre-load tag cache once for the entire batch operation
    this.tagCache = null;

    const stats: NormalizationStats = {
      entities_processed: 0,
      tags_created: 0,
      relations_created: 0,
      tags_cleaned: 0,
    };

    let offset = 0;

    while (true) {
      const rows = this.fetchEntityBatch(batchSize, offset);
      if (rows.length === 0) break;

      for (const row of rows) {
        try {
          await this.processEntityRow(row, stats, userId);
        } catch (error) {
          logger.error('Failed to normalize tags for entity', {
            entityId: row.id,
            error: (error as Error).message,
          });
        }
      }

      offset += batchSize;
      logger.info(
        `Tag normalization progress: ${stats.entities_processed} entities processed, ` +
          `${stats.tags_created} tags created, ${stats.relations_created} relations created`
      );

      if (rows.length < batchSize) break;
    }

    logger.info('Tag normalization complete', stats);
    return stats;
  }

  /**
   * Migrate all `has_tag` relations to `tagged_with`.
   * Creates new `tagged_with` relations and soft-deletes original `has_tag` ones.
   */
  async migrateHasTagRelations(): Promise<{
    migrated: number;
    duplicates_skipped: number;
  }> {
    const result = { migrated: 0, duplicates_skipped: 0 };

    const hasTagResult = await this.relationshipService.queryRelations({
      relation_type: 'has_tag',
      is_current: true,
    });

    if (!hasTagResult.success || !hasTagResult.data) {
      return result;
    }

    for (const relation of hasTagResult.data) {
      const alreadyExists = await this.hasTaggedWithRelation(
        relation.from_entity_id,
        relation.to_entity_id
      );

      if (alreadyExists) {
        result.duplicates_skipped++;
      } else {
        const createResult = await this.relationshipService.createRelation({
          from: relation.from_entity_id,
          to: relation.to_entity_id,
          type: 'tagged_with',
          properties: relation.properties || {},
        });
        if (!createResult.success) {
          logger.error(
            'Failed to create tagged_with replacement for has_tag relation',
            {
              relationId: relation.id,
              from: relation.from_entity_id,
              to: relation.to_entity_id,
              error: createResult.error,
            }
          );
          continue; // Skip soft-delete — preserve original has_tag relation
        }
        result.migrated++;
      }

      // Soft-delete the has_tag relation only after successful migration
      await this.relationshipService.deleteRelation(relation.id);
    }

    logger.info('has_tag to tagged_with migration complete', result);
    return result;
  }
}
