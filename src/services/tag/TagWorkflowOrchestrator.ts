/**
 * TagWorkflowOrchestrator - Business Workflows Layer for Tags
 *
 * Coordinates complex tagging workflows including creation, hierarchy management,
 * and entity tagging using Knowledge Graph architecture.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import {
  EntityService,
  Entity,
  CreateEntityOptions,
  EntityType,
} from '../kg/EntityService';
import { RelationshipService } from '../kg/RelationshipService';
import { SearchService } from '../kg/SearchService';
import { TransactionManager } from '../kg/TransactionManager';

// Tag-specific interfaces
export interface Tag {
  id: string;
  name: string;
  description?: string;
  color?: string;
  parent_tag_id?: string;
  usage_count?: number;
  created_at: string;
  updated_at: string;
}

export interface TagWorkflowData {
  information: {
    name: string;
    description?: string;
    color?: string;
    parent_tag_id?: string;
  };
  hierarchy?: {
    parent_tag_name?: string;
    child_tags?: string[];
  };
}

export interface TagWorkflowResult {
  tagId: string;
  isNewTag: boolean;
  parentRelationshipId?: string;
  childRelationshipIds: string[];
}

export interface TagHierarchy {
  tag: Tag;
  parent?: Tag;
  children: Tag[];
  level: number;
  path: string[];
}

export interface BulkTaggingOptions {
  entity_ids: string[];
  tag_ids: string[];
  overwrite_existing?: boolean;
  create_missing_tags?: boolean;
}

export interface BulkTaggingResult {
  total_entities: number;
  successfully_tagged: number;
  failed: number;
  relationships_created: number;
  errors: Array<{ entity_id: string; error: string }>;
}

/**
 * Orchestrates complex tag workflows using Knowledge Graph architecture
 */
export class TagWorkflowOrchestrator extends BaseService {
  private transactionManager: TransactionManager;

  constructor(
    private entityService: EntityService,
    private relationshipService: RelationshipService,
    private searchService: SearchService,
    db: any // DatabaseService dependency for TransactionManager
  ) {
    super('TagWorkflowOrchestrator', db);
    this.transactionManager = new TransactionManager(db);
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all dependent services
      await Promise.all([
        this.entityService.initialize(),
        this.relationshipService.initialize(),
        this.searchService.initialize(),
      ]);

      this.initialized = true;
      logger.info('TagWorkflowOrchestrator initialized');
    } catch (error) {
      logger.error('TagWorkflowOrchestrator initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // Tag Creation Workflow
  // ============================================

  /**
   * Execute the complete tag creation workflow
   */
  async executeCreateWorkflow(
    workflowData: TagWorkflowData
  ): Promise<ServiceResult<TagWorkflowResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        logger.info('Starting tag creation workflow', { workflowData });

        // Step 1: Validate input data
        const validation = this.validateWorkflowData(workflowData);
        if (!validation.success) {
          return ServiceResultBuilder.validationError(
            validation.errors || ['Validation failed']
          );
        }

        // Step 2: Check if tag already exists
        const existingTag = await this.findTagByName(
          workflowData.information.name
        );
        if (existingTag.success && existingTag.data) {
          logger.info('Tag already exists', {
            tagName: workflowData.information.name,
            existingTagId: existingTag.data.id,
          });
          return ServiceResultBuilder.success({
            tagId: existingTag.data.id,
            isNewTag: false,
            childRelationshipIds: [],
          });
        }

        // Steps 3-5: Execute within transaction for atomicity
        const transactionResult =
          await this.transactionManager.executeWithRetry(
            async (tx) => {
              // Step 3: Create tag entity in Knowledge Graph
              const tagData = this.buildTagEntityData(workflowData.information);
              const createResult = await this.entityService.createEntity({
                type: 'Tag',
                data: tagData,
              } as CreateEntityOptions);

              if (!createResult.success || !createResult.data) {
                throw new Error('Failed to create tag entity');
              }

              const tagEntity = createResult.data;
              let parentRelationshipId: string | undefined;
              const childRelationshipIds: string[] = [];

              // Step 4: Create parent relationship if specified
              if (workflowData.information.parent_tag_id) {
                const parentRelationResult =
                  await this.relationshipService.createRelation({
                    from: tagEntity.id,
                    to: workflowData.information.parent_tag_id,
                    type: 'child_of',
                    properties: { relationship_type: 'tag_hierarchy' },
                  });

                if (parentRelationResult.success && parentRelationResult.data) {
                  parentRelationshipId = parentRelationResult.data.id;
                } else {
                  throw new Error('Failed to create parent relationship');
                }
              }

              // Step 5: Create child relationships if specified
              if (
                workflowData.hierarchy?.child_tags &&
                workflowData.hierarchy.child_tags.length > 0
              ) {
                for (const childTagName of workflowData.hierarchy.child_tags) {
                  const childTag = await this.findOrCreateTag(childTagName);
                  if (!childTag.success || !childTag.data) {
                    throw new Error(
                      `Failed to create/find child tag: ${childTagName}`
                    );
                  }

                  const childRelationResult =
                    await this.relationshipService.createRelation({
                      from: childTag.data.id,
                      to: tagEntity.id,
                      type: 'child_of',
                      properties: { relationship_type: 'tag_hierarchy' },
                    });

                  if (childRelationResult.success && childRelationResult.data) {
                    childRelationshipIds.push(childRelationResult.data.id);
                  } else {
                    throw new Error(
                      `Failed to create child relationship for: ${childTagName}`
                    );
                  }
                }
              }

              return {
                tagEntity,
                parentRelationshipId,
                childRelationshipIds,
              };
            },
            3, // maxRetries
            'TagCreationWorkflow'
          );

        if (!transactionResult.success || !transactionResult.data) {
          return ServiceResultBuilder.error(
            transactionResult.error || 'Transaction failed'
          );
        }

        const { tagEntity, parentRelationshipId, childRelationshipIds } =
          transactionResult.data;

        logger.info('Tag creation workflow completed', {
          tagId: tagEntity.id,
          tagName: tagEntity.name,
          hasParent: !!parentRelationshipId,
          childrenCount: childRelationshipIds.length,
        });

        return ServiceResultBuilder.success({
          tagId: tagEntity.id,
          isNewTag: true,
          parentRelationshipId,
          childRelationshipIds,
        });
      },
      createErrorContext('executeCreateWorkflow', 'TagWorkflowOrchestrator', {
        workflowData,
      }),
      'Tag Creation Workflow'
    );
  }

  // ============================================
  // Tag Hierarchy Management
  // ============================================

  /**
   * Get the complete tag hierarchy starting from root tags
   */
  async getTagHierarchy(
    rootTagId?: string
  ): Promise<ServiceResult<TagHierarchy[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        if (rootTagId) {
          // Get hierarchy for specific tag
          const hierarchy = await this.buildTagHierarchy(rootTagId, 0);
          return ServiceResultBuilder.success([hierarchy]);
        }

        // Get all root tags (tags with no parent)
        const rootTags = await this.getRootTags();
        if (!rootTags.success || !rootTags.data) {
          return ServiceResultBuilder.error('Failed to get root tags');
        }

        const hierarchies: TagHierarchy[] = [];
        for (const rootTag of rootTags.data) {
          const hierarchy = await this.buildTagHierarchy(rootTag.id, 0);
          hierarchies.push(hierarchy);
        }

        return ServiceResultBuilder.success(hierarchies);
      },
      createErrorContext('getTagHierarchy', 'TagWorkflowOrchestrator', {
        rootTagId,
      }),
      'Tag Hierarchy Retrieval'
    );
  }

  /**
   * Move a tag to a new parent (reorganize hierarchy)
   */
  async moveTag(
    tagId: string,
    newParentId?: string
  ): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Remove existing parent relationship
        const existingRelations = await this.relationshipService.queryRelations(
          {
            from_entity_id: tagId,
            relation_type: 'child_of',
          }
        );

        if (existingRelations.success && existingRelations.data) {
          for (const relation of existingRelations.data) {
            await this.relationshipService.deleteRelation(relation.id);
          }
        }

        // Create new parent relationship if specified
        if (newParentId) {
          const createResult = await this.relationshipService.createRelation({
            from: tagId,
            to: newParentId,
            type: 'child_of',
            properties: { relationship_type: 'tag_hierarchy' },
          });

          if (!createResult.success) {
            return ServiceResultBuilder.error(
              'Failed to create new parent relationship'
            );
          }
        }

        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('moveTag', 'TagWorkflowOrchestrator', {
        tagId,
        newParentId,
      }),
      'Tag Move Operation'
    );
  }

  // ============================================
  // Entity Tagging Operations
  // ============================================

  /**
   * Tag multiple entities with multiple tags
   */
  async bulkTagEntities(
    options: BulkTaggingOptions
  ): Promise<ServiceResult<BulkTaggingResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const result: BulkTaggingResult = {
          total_entities: options.entity_ids.length,
          successfully_tagged: 0,
          failed: 0,
          relationships_created: 0,
          errors: [],
        };

        for (const entityId of options.entity_ids) {
          // Wrap each entity's tagging in its own transaction
          const entityTransactionResult =
            await this.transactionManager.executeWithRetry(
              async (tx) => {
                let entityTagCount = 0;

                // If overwrite_existing, remove all existing tag relationships
                if (options.overwrite_existing) {
                  await this.removeAllTagsFromEntity(entityId);
                }

                // Add each tag to the entity
                for (const tagId of options.tag_ids) {
                  // Verify tag exists or create if missing
                  let actualTagId = tagId;
                  if (options.create_missing_tags) {
                    const tagResult = await this.findOrCreateTag(tagId);
                    if (tagResult.success && tagResult.data) {
                      actualTagId = tagResult.data.id;
                    } else {
                      throw new Error(`Failed to create/find tag: ${tagId}`);
                    }
                  }

                  // Create the tagging relationship
                  const relationResult =
                    await this.relationshipService.createRelation({
                      from: entityId,
                      to: actualTagId,
                      type: 'tagged_with',
                      properties: {
                        tagged_at: new Date().toISOString(),
                        tagged_by: 'system',
                      },
                    });

                  if (relationResult.success) {
                    entityTagCount++;
                  } else {
                    throw new Error(
                      `Failed to create tag relationship: ${tagId}`
                    );
                  }
                }

                return { entityTagCount };
              },
              2, // maxRetries for bulk operations
              `BulkTagging-Entity-${entityId}`
            );

          if (entityTransactionResult.success && entityTransactionResult.data) {
            const { entityTagCount } = entityTransactionResult.data;

            if (entityTagCount > 0) {
              result.successfully_tagged++;
              result.relationships_created += entityTagCount;
            } else {
              result.failed++;
              result.errors.push({
                entity_id: entityId,
                error: 'No tags were successfully applied',
              });
            }
          } else {
            result.failed++;
            result.errors.push({
              entity_id: entityId,
              error: entityTransactionResult.error || 'Transaction failed',
            });
          }
        }

        logger.info('Bulk tagging completed', result);
        return ServiceResultBuilder.success(result);
      },
      createErrorContext('bulkTagEntities', 'TagWorkflowOrchestrator', options),
      'Bulk Entity Tagging'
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

        // Find all tagged_with relationships for this tag
        const relations = await this.relationshipService.queryRelations({
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        });

        if (!relations.success || !relations.data) {
          return ServiceResultBuilder.success([]);
        }

        const entities: Entity[] = [];
        for (const relation of relations.data) {
          const entityResult = await this.entityService.getEntity(
            relation.from_entity_id
          );
          if (entityResult.success && entityResult.data) {
            const entity = entityResult.data;
            if (!entityType || entity.type === entityType) {
              entities.push(entity);
            }
          }
        }

        return ServiceResultBuilder.success(entities);
      },
      createErrorContext('getEntitiesWithTag', 'TagWorkflowOrchestrator', {
        tagId,
        entityType,
      }),
      'Get Tagged Entities'
    );
  }

  /**
   * Get all tags for a specific entity
   */
  async getTagsForEntity(entityId: string): Promise<ServiceResult<Tag[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Find all tagged_with relationships for this entity
        const relations = await this.relationshipService.queryRelations({
          from_entity_id: entityId,
          relation_type: 'tagged_with',
        });

        if (!relations.success || !relations.data) {
          return ServiceResultBuilder.success([]);
        }

        const tags: Tag[] = [];
        for (const relation of relations.data) {
          const tagResult = await this.entityService.getEntity(
            relation.to_entity_id
          );
          if (tagResult.success && tagResult.data) {
            const tag = this.entityToTag(tagResult.data);
            tags.push(tag);
          }
        }

        return ServiceResultBuilder.success(tags);
      },
      createErrorContext('getTagsForEntity', 'TagWorkflowOrchestrator', {
        entityId,
      }),
      'Get Entity Tags'
    );
  }

  // ============================================
  // Tag Management Operations
  // ============================================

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

        const searchResult = await this.searchService.search({
          query,
          entity_types: ['Tag'],
          limit,
        });

        if (!searchResult.success || !searchResult.data) {
          return ServiceResultBuilder.success([]);
        }

        const tags = searchResult.data.map((result) =>
          this.entityToTag(result.entity)
        );
        return ServiceResultBuilder.success(tags);
      },
      createErrorContext('searchTags', 'TagWorkflowOrchestrator', {
        query,
        limit,
      }),
      'Tag Search'
    );
  }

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

        const relations = await this.relationshipService.queryRelations({
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        });

        if (!relations.success || !relations.data) {
          return ServiceResultBuilder.success({
            total_usage: 0,
            usage_by_type: {} as Record<EntityType, number>,
            recent_usage: [],
          });
        }

        const usageByType: Record<string, number> = {};
        const recentUsage: Array<{
          entity_id: string;
          entity_type: EntityType;
          tagged_at: string;
        }> = [];

        for (const relation of relations.data) {
          const entityResult = await this.entityService.getEntity(
            relation.from_entity_id
          );
          if (entityResult.success && entityResult.data) {
            const entity = entityResult.data;

            // Count by type
            usageByType[entity.type] = (usageByType[entity.type] || 0) + 1;

            // Add to recent usage
            recentUsage.push({
              entity_id: entity.id,
              entity_type: entity.type,
              tagged_at:
                relation.properties?.tagged_at ||
                relation.created_at?.toISOString() ||
                new Date().toISOString(),
            });
          }
        }

        // Sort recent usage by date (most recent first)
        recentUsage.sort(
          (a, b) =>
            new Date(b.tagged_at).getTime() - new Date(a.tagged_at).getTime()
        );

        return ServiceResultBuilder.success({
          total_usage: relations.data.length,
          usage_by_type: usageByType as Record<EntityType, number>,
          recent_usage: recentUsage.slice(0, 10), // Return last 10 usages
        });
      },
      createErrorContext('getTagUsageStats', 'TagWorkflowOrchestrator', {
        tagId,
      }),
      'Tag Usage Statistics'
    );
  }

  // ============================================
  // Helper Methods
  // ============================================

  private validateWorkflowData(data: TagWorkflowData): {
    success: boolean;
    errors?: string[];
  } {
    const errors: string[] = [];

    if (!data.information) {
      errors.push('Tag information is required');
    } else {
      if (!data.information.name) {
        errors.push('Tag name is required');
      }
    }

    return errors.length > 0 ? { success: false, errors } : { success: true };
  }

  private buildTagEntityData(
    information: TagWorkflowData['information']
  ): Record<string, any> {
    return {
      name: information.name,
      description: information.description || null,
      color: information.color || null,
      usage_count: 0,
    };
  }

  private async findTagByName(
    name: string
  ): Promise<ServiceResult<Entity | null>> {
    const searchResult = await this.searchService.search({
      query: name,
      entity_types: ['Tag'],
      limit: 1,
    });

    if (
      !searchResult.success ||
      !searchResult.data ||
      searchResult.data.length === 0
    ) {
      return ServiceResultBuilder.success(null);
    }

    // Check for exact name match
    const exactMatch = searchResult.data.find(
      (result) => result.entity.name.toLowerCase() === name.toLowerCase()
    );

    return ServiceResultBuilder.success(exactMatch?.entity || null);
  }

  private async findOrCreateTag(
    tagNameOrId: string
  ): Promise<ServiceResult<Entity>> {
    // First try to get by ID
    const byIdResult = await this.entityService.getEntity(tagNameOrId);
    if (byIdResult.success && byIdResult.data) {
      return ServiceResultBuilder.success(byIdResult.data);
    }

    // Try to find by name
    const byNameResult = await this.findTagByName(tagNameOrId);
    if (byNameResult.success && byNameResult.data) {
      return ServiceResultBuilder.success(byNameResult.data);
    }

    // Create new tag
    return this.entityService.createEntity({
      type: 'Tag',
      data: {
        name: tagNameOrId,
        description: `Auto-created tag: ${tagNameOrId}`,
        usage_count: 0,
      },
    });
  }

  private async getRootTags(): Promise<ServiceResult<Tag[]>> {
    // Get all tags that don't have a parent (no incoming 'child_of' relationships)
    const allTagsResult = await this.entityService.getEntitiesByType('Tag');
    if (!allTagsResult.success || !allTagsResult.data) {
      return ServiceResultBuilder.success([]);
    }

    const rootTags: Tag[] = [];
    for (const tagEntity of allTagsResult.data) {
      const parentRelations = await this.relationshipService.queryRelations({
        from_entity_id: tagEntity.id,
        relation_type: 'child_of',
      });

      // If no parent relationships, it's a root tag
      if (
        !parentRelations.success ||
        !parentRelations.data ||
        parentRelations.data.length === 0
      ) {
        rootTags.push(this.entityToTag(tagEntity));
      }
    }

    return ServiceResultBuilder.success(rootTags);
  }

  private async buildTagHierarchy(
    tagId: string,
    level: number
  ): Promise<TagHierarchy> {
    const tagResult = await this.entityService.getEntity(tagId);
    const tag = tagResult.data ? this.entityToTag(tagResult.data) : null;

    if (!tag) {
      throw new Error(`Tag not found: ${tagId}`);
    }

    // Get parent
    const parentRelations = await this.relationshipService.queryRelations({
      from_entity_id: tagId,
      relation_type: 'child_of',
    });
    let parent: Tag | undefined;
    if (
      parentRelations.success &&
      parentRelations.data &&
      parentRelations.data.length > 0
    ) {
      const parentResult = await this.entityService.getEntity(
        parentRelations.data[0].to_entity_id
      );
      if (parentResult.success && parentResult.data) {
        parent = this.entityToTag(parentResult.data);
      }
    }

    // Get children
    const childRelations = await this.relationshipService.queryRelations({
      to_entity_id: tagId,
      relation_type: 'child_of',
    });
    const children: Tag[] = [];
    if (childRelations.success && childRelations.data) {
      for (const relation of childRelations.data) {
        const childResult = await this.entityService.getEntity(
          relation.from_entity_id
        );
        if (childResult.success && childResult.data) {
          children.push(this.entityToTag(childResult.data));
        }
      }
    }

    // Build path (simplified - would need recursive traversal for full path)
    const path: string[] = [tag.name];
    if (parent) {
      path.unshift(parent.name);
    }

    return {
      tag,
      parent,
      children,
      level,
      path,
    };
  }

  private async removeAllTagsFromEntity(entityId: string): Promise<void> {
    const relations = await this.relationshipService.queryRelations({
      from_entity_id: entityId,
      relation_type: 'tagged_with',
    });

    if (relations.success && relations.data) {
      for (const relation of relations.data) {
        await this.relationshipService.deleteRelation(relation.id);
      }
    }
  }

  private entityToTag(entity: Entity): Tag {
    return {
      id: entity.id,
      name: entity.name,
      description: entity.properties.description || undefined,
      color: entity.properties.color || undefined,
      parent_tag_id: entity.properties.parent_tag_id || undefined,
      usage_count: entity.properties.usage_count || 0,
      created_at: entity.created_at?.toISOString() || new Date().toISOString(),
      updated_at: entity.updated_at?.toISOString() || new Date().toISOString(),
    };
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('TagWorkflowOrchestrator shut down');
  }
}
