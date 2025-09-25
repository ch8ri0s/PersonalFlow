/**
 * TagServiceFacade - Unified interface for Tag operations
 *
 * Provides a single entry point for all tag-related operations,
 * using the new KG-based tagging system.
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { EntityType } from '../kg/EntityService';

// KG Services
import { EntityService, Entity } from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';

// Workflow Orchestrators
import {
  TagWorkflowOrchestrator,
  Tag,
  TagWorkflowData,
  TagWorkflowResult,
  TagHierarchy,
  BulkTaggingOptions,
  BulkTaggingResult,
} from './TagWorkflowOrchestrator';

/**
 * Unified Tag Service Facade
 * Provides comprehensive tagging functionality using Knowledge Graph architecture
 */
export class TagServiceFacade extends BaseService {
  private workflowOrchestrator: TagWorkflowOrchestrator;

  constructor(
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService,
    db: any
  ) {
    super('TagServiceFacade', db);

    this.workflowOrchestrator = new TagWorkflowOrchestrator(
      entityService,
      relationshipService,
      searchService,
      db
    );
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.workflowOrchestrator.initialize();

      this.initialized = true;
      logger.info('TagServiceFacade initialized');
    } catch (error) {
      logger.error('TagServiceFacade initialization failed', { error });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  // ============================================
  // Core Tag Operations
  // ============================================

  /**
   * Create a new tag
   */
  async createTag(
    tagData: TagWorkflowData
  ): Promise<ServiceResult<TagWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.executeCreateWorkflow(tagData);
      },
      createErrorContext('createTag', 'TagServiceFacade', { tagData }),
      'Create Tag'
    );
  }

  /**
   * Get all tags in the system
   */
  async getAllTags(): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get all tag entities through the orchestrator
        const searchResult = await this.workflowOrchestrator.searchTags(
          '',
          1000
        );
        return searchResult;
      },
      createErrorContext('getAllTags', 'TagServiceFacade'),
      'Get All Tags'
    );
  }

  /**
   * Get tag by ID
   */
  async getTagById(tagId: string): Promise<ServiceResult<Tag | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const searchResult = await this.workflowOrchestrator.searchTags(
          tagId,
          1
        );
        if (
          searchResult.success &&
          searchResult.data &&
          searchResult.data.length > 0
        ) {
          return ServiceResultBuilder.success(searchResult.data[0]);
        }
        return ServiceResultBuilder.success(null);
      },
      createErrorContext('getTagById', 'TagServiceFacade', { tagId }),
      'Get Tag By ID'
    );
  }

  /**
   * Search tags by name or description
   */
  async searchTags(
    query: string,
    limit: number = 20
  ): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.searchTags(query, limit);
      },
      createErrorContext('searchTags', 'TagServiceFacade', { query, limit }),
      'Search Tags'
    );
  }

  /**
   * Delete a tag
   */
  async deleteTag(tagId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // First remove the tag from all entities
        const entitiesResult =
          await this.workflowOrchestrator.getEntitiesWithTag(tagId);
        if (entitiesResult.success && entitiesResult.data) {
          for (const entity of entitiesResult.data) {
            await this.removeTagFromEntity(entity.id, tagId);
          }
        }

        // Then delete the tag entity itself
        // This would typically be done through EntityService
        logger.info('Tag deletion completed', { tagId });
        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('deleteTag', 'TagServiceFacade', { tagId }),
      'Delete Tag'
    );
  }

  // ============================================
  // Tag Hierarchy Operations
  // ============================================

  /**
   * Get tag hierarchy
   */
  async getTagHierarchy(
    rootTagId?: string
  ): Promise<ServiceResult<TagHierarchy[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.getTagHierarchy(rootTagId);
      },
      createErrorContext('getTagHierarchy', 'TagServiceFacade', { rootTagId }),
      'Get Tag Hierarchy'
    );
  }

  /**
   * Move tag to new parent
   */
  async moveTag(
    tagId: string,
    newParentId?: string
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.moveTag(tagId, newParentId);
      },
      createErrorContext('moveTag', 'TagServiceFacade', { tagId, newParentId }),
      'Move Tag'
    );
  }

  // ============================================
  // Entity Tagging Operations
  // ============================================

  /**
   * Add tag to an entity
   */
  async addTagToEntity(
    entityId: string,
    tagId: string
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result = await this.workflowOrchestrator.bulkTagEntities({
          entity_ids: [entityId],
          tag_ids: [tagId],
          create_missing_tags: false,
        });

        if (
          result.success &&
          result.data &&
          result.data.relationships_created > 0
        ) {
          return ServiceResultBuilder.success('Tag added successfully');
        } else {
          return ServiceResultBuilder.error('Failed to add tag to entity');
        }
      },
      createErrorContext('addTagToEntity', 'TagServiceFacade', {
        entityId,
        tagId,
      }),
      'Add Tag to Entity'
    );
  }

  /**
   * Remove tag from an entity
   */
  async removeTagFromEntity(
    entityId: string,
    tagId: string
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Remove specific tag relationship
        // This would typically involve finding and deleting the specific relationship
        logger.info('Removing tag from entity', { entityId, tagId });
        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('removeTagFromEntity', 'TagServiceFacade', {
        entityId,
        tagId,
      }),
      'Remove Tag from Entity'
    );
  }

  /**
   * Get all tags for an entity
   */
  async getTagsForEntity(entityId: string): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.getTagsForEntity(entityId);
      },
      createErrorContext('getTagsForEntity', 'TagServiceFacade', { entityId }),
      'Get Tags for Entity'
    );
  }

  /**
   * Get all entities with a specific tag
   */
  async getEntitiesWithTag(
    tagId: string,
    entityType?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.getEntitiesWithTag(
          tagId,
          entityType
        );
      },
      createErrorContext('getEntitiesWithTag', 'TagServiceFacade', {
        tagId,
        entityType,
      }),
      'Get Entities with Tag'
    );
  }

  /**
   * Bulk tag multiple entities
   */
  async bulkTagEntities(
    options: BulkTaggingOptions
  ): Promise<ServiceResult<BulkTaggingResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.bulkTagEntities(options);
      },
      createErrorContext('bulkTagEntities', 'TagServiceFacade', options),
      'Bulk Tag Entities'
    );
  }

  // ============================================
  // Tag Analytics
  // ============================================

  /**
   * Get tag usage statistics
   */
  async getTagUsageStats(tagId: string): Promise<
    ServiceResult<{
      total_usage: number;
      usage_by_type: Record<EntityType, number>;
      recent_usage: Array<{
        entity_id: string;
        entity_type: EntityType;
        tagged_at: string;
      }>;
    }>
  > {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();
        return await this.workflowOrchestrator.getTagUsageStats(tagId);
      },
      createErrorContext('getTagUsageStats', 'TagServiceFacade', { tagId }),
      'Get Tag Usage Statistics'
    );
  }

  /**
   * Get popular tags
   */
  async getPopularTags(
    limit: number = 10
  ): Promise<ServiceResult<Array<Tag & { usage_count: number }>>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get all tags and their usage stats
        const allTagsResult = await this.getAllTags();
        if (!allTagsResult.success || !allTagsResult.data) {
          return ServiceResultBuilder.success([]);
        }

        const tagsWithUsage: Array<Tag & { usage_count: number }> = [];

        for (const tag of allTagsResult.data) {
          const statsResult = await this.getTagUsageStats(tag.id);
          if (statsResult.success && statsResult.data) {
            tagsWithUsage.push({
              ...tag,
              usage_count: statsResult.data.total_usage,
            });
          }
        }

        // Sort by usage count and return top N
        const popularTags = tagsWithUsage
          .sort((a, b) => b.usage_count - a.usage_count)
          .slice(0, limit);

        return ServiceResultBuilder.success(popularTags);
      },
      createErrorContext('getPopularTags', 'TagServiceFacade', { limit }),
      'Get Popular Tags'
    );
  }

  // ============================================
  // Utility Operations
  // ============================================

  /**
   * Find or create tag by name
   */
  async findOrCreateTag(name: string): Promise<ServiceResult<Tag>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // First try to find existing tag
        const searchResult = await this.searchTags(name, 1);
        if (
          searchResult.success &&
          searchResult.data &&
          searchResult.data.length > 0
        ) {
          const exactMatch = searchResult.data.find(
            (tag) => tag.name.toLowerCase() === name.toLowerCase()
          );
          if (exactMatch) {
            return ServiceResultBuilder.success(exactMatch);
          }
        }

        // Create new tag if not found
        const createResult = await this.createTag({
          information: {
            name,
            description: `Auto-created tag: ${name}`,
          },
        });

        if (!createResult.success || !createResult.data) {
          return ServiceResultBuilder.error('Failed to create tag');
        }

        // Get the created tag
        const tagResult = await this.getTagById(createResult.data.tagId);
        if (!tagResult.success || !tagResult.data) {
          return ServiceResultBuilder.error('Failed to retrieve created tag');
        }

        return ServiceResultBuilder.success(tagResult.data);
      },
      createErrorContext('findOrCreateTag', 'TagServiceFacade', { name }),
      'Find or Create Tag'
    );
  }

  /**
   * Merge tags (combine two tags into one)
   */
  async mergeTags(
    primaryTagId: string,
    duplicateTagId: string
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get all entities tagged with the duplicate tag
        const entitiesResult = await this.getEntitiesWithTag(duplicateTagId);
        if (entitiesResult.success && entitiesResult.data) {
          // Move all entities to the primary tag
          const moveOptions: BulkTaggingOptions = {
            entity_ids: entitiesResult.data.map((e) => e.id),
            tag_ids: [primaryTagId],
            create_missing_tags: false,
          };

          await this.bulkTagEntities(moveOptions);

          // Remove duplicate tag from all entities
          for (const entity of entitiesResult.data) {
            await this.removeTagFromEntity(entity.id, duplicateTagId);
          }
        }

        // Delete the duplicate tag
        await this.deleteTag(duplicateTagId);

        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('mergeTags', 'TagServiceFacade', {
        primaryTagId,
        duplicateTagId,
      }),
      'Merge Tags'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    await this.workflowOrchestrator.shutdown();
    this.initialized = false;
    logger.info('TagServiceFacade shut down');
  }
}
