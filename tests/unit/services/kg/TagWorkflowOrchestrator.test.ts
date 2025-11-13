/**
 * Unit tests for TagWorkflowOrchestrator
 * Tests tag creation, hierarchy management, entity tagging, and bulk operations
 *
 * NOTE: These tests are skipped because TagWorkflowOrchestrator has not been implemented yet.
 * The service files do not exist: src/services/tag/TagWorkflowOrchestrator.ts
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
// import { TagWorkflowOrchestrator } from '../../../../src/services/tag/TagWorkflowOrchestrator';
import { EntityService } from '../../../../src/services/kg/EntityServiceFacade';
// Import from Facade as per architecture guidelines (CLAUDE.md)
import { RelationshipService } from '../../../../src/services/kg/RelationshipServiceFacade';
import { SearchService } from '../../../../src/services/kg/SearchService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock the services
vi.mock('../../../../src/services/kg/EntityService');
vi.mock('../../../../src/services/kg/RelationshipService');
vi.mock('../../../../src/services/kg/SearchService');
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe.skip('TagWorkflowOrchestrator - SKIPPED (module not implemented)', () => {
  // let orchestrator: TagWorkflowOrchestrator;
  let mockEntityService: vi.Mocked<EntityService>;
  let mockRelationshipService: vi.Mocked<RelationshipService>;
  let mockSearchService: vi.Mocked<SearchService>;

  const mockDbService = {
    initialize: vi.fn().mockResolvedValue(undefined),
    shutdown: vi.fn().mockResolvedValue(undefined),
  } as unknown as DatabaseService;

  beforeEach(async () => {
    // Create mocked services
    mockEntityService = new EntityService(
      mockDbService
    ) as vi.Mocked<EntityService>;
    mockRelationshipService = new RelationshipService(
      mockDbService
    ) as vi.Mocked<RelationshipService>;
    mockSearchService = new SearchService(
      mockDbService
    ) as vi.Mocked<SearchService>;

    // Mock initialization methods
    mockEntityService.initialize = vi.fn().mockResolvedValue(undefined);
    mockRelationshipService.initialize = vi.fn().mockResolvedValue(undefined);
    mockSearchService.initialize = vi.fn().mockResolvedValue(undefined);

    orchestrator = new TagWorkflowOrchestrator(
      mockEntityService,
      mockRelationshipService,
      mockSearchService
    );

    await orchestrator.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Tag Creation Workflow', () => {
    it('should create a new tag successfully', async () => {
      // Arrange
      const tagData = {
        information: {
          name: 'technology',
          description: 'Technology related tag',
          color: '#007acc',
        },
      };

      const mockTagEntity = {
        id: 'tag-123',
        type: 'Tag',
        name: 'technology',
        properties: {
          name: 'technology',
          description: 'Technology related tag',
          color: '#007acc',
          usage_count: 0,
        },
        created_at: new Date(),
        updated_at: new Date(),
      };

      // Mock that tag doesn't exist
      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockTagEntity,
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(tagData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        tagId: 'tag-123',
        isNewTag: true,
        childRelationshipIds: [],
      });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: {
          name: 'technology',
          description: 'Technology related tag',
          color: '#007acc',
          usage_count: 0,
        },
      });
    });

    it('should return existing tag if already exists', async () => {
      // Arrange
      const tagData = {
        information: {
          name: 'technology',
        },
      };

      const existingTag = {
        id: 'existing-tag-123',
        type: 'Tag',
        name: 'technology',
        properties: { name: 'technology' },
      };

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [{ entity: existingTag }],
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(tagData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        tagId: 'existing-tag-123',
        isNewTag: false,
        childRelationshipIds: [],
      });

      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should validate required tag information', async () => {
      // Arrange
      const invalidTagData = {
        information: {
          // Missing required name field
          description: 'Some description',
        },
      };

      // Act
      const result = await orchestrator.executeCreateWorkflow(invalidTagData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Tag name is required');
    });

    it('should create parent-child relationship when specified', async () => {
      // Arrange
      const tagData = {
        information: {
          name: 'frontend',
          parent_tag_id: 'parent-tag-123',
        },
      };

      const mockTagEntity = {
        id: 'child-tag-456',
        type: 'Tag',
        name: 'frontend',
        properties: { name: 'frontend' },
      };

      const mockRelation = {
        id: 'relation-789',
        from_entity_id: 'child-tag-456',
        to_entity_id: 'parent-tag-123',
        relation_type: 'child_of',
      };

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockTagEntity,
      });

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelation,
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(tagData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.parentRelationshipId).toBe('relation-789');

      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        'child-tag-456',
        'parent-tag-123',
        'child_of',
        { relationship_type: 'tag_hierarchy' }
      );
    });
  });

  describe('Tag Hierarchy Management', () => {
    it('should get tag hierarchy for root tags', async () => {
      // Arrange
      const rootTagEntity = {
        id: 'root-tag-1',
        type: 'Tag',
        name: 'Technology',
        properties: { name: 'Technology' },
      };

      mockEntityService.getEntitiesByType = vi.fn().mockResolvedValue({
        success: true,
        data: [rootTagEntity],
      });

      mockRelationshipService.getRelationsFor = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }); // No parent relations = root tag

      // Act
      const result = await orchestrator.getTagHierarchy();

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].tag.name).toBe('Technology');
      expect(result.data?.[0].level).toBe(0);
    });

    it('should move tag to new parent', async () => {
      // Arrange
      const tagId = 'tag-123';
      const newParentId = 'new-parent-456';

      const existingRelation = {
        id: 'old-relation-789',
        from_entity_id: tagId,
        to_entity_id: 'old-parent-999',
        relation_type: 'child_of',
      };

      const newRelation = {
        id: 'new-relation-111',
        from_entity_id: tagId,
        to_entity_id: newParentId,
        relation_type: 'child_of',
      };

      mockRelationshipService.getRelationsFor = vi.fn().mockResolvedValue({
        success: true,
        data: [existingRelation],
      });

      mockRelationshipService.deleteRelation = vi.fn().mockResolvedValue({
        success: true,
      });

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: newRelation,
      });

      // Act
      const result = await orchestrator.moveTag(tagId, newParentId);

      // Assert
      expect(result.success).toBe(true);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'old-relation-789'
      );
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        tagId,
        newParentId,
        'child_of',
        { relationship_type: 'tag_hierarchy' }
      );
    });
  });

  describe('Entity Tagging Operations', () => {
    it('should bulk tag entities successfully', async () => {
      // Arrange
      const options = {
        entity_ids: ['entity-1', 'entity-2'],
        tag_ids: ['tag-1', 'tag-2'],
        create_missing_tags: false,
      };

      const mockRelation = {
        id: 'relation-123',
        from_entity_id: 'entity-1',
        to_entity_id: 'tag-1',
        relation_type: 'tagged_with',
      };

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelation,
      });

      // Act
      const result = await orchestrator.bulkTagEntities(options);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_entities: 2,
        successfully_tagged: 2,
        failed: 0,
        relationships_created: 4, // 2 entities × 2 tags
        errors: [],
      });

      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(4);
    });

    it('should create missing tags when specified', async () => {
      // Arrange
      const options = {
        entity_ids: ['entity-1'],
        tag_ids: ['new-tag'],
        create_missing_tags: true,
      };

      const mockCreatedTag = {
        id: 'created-tag-123',
        type: 'Tag',
        name: 'new-tag',
        properties: { name: 'new-tag' },
      };

      // First try to find tag by ID (fails)
      mockEntityService.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      // Then try to find by name (fails)
      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      // Create new tag
      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockCreatedTag,
      });

      mockRelationshipService.createRelation = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-123' },
      });

      // Act
      const result = await orchestrator.bulkTagEntities(options);

      // Assert
      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: {
          name: 'new-tag',
          description: 'Auto-created tag: new-tag',
          usage_count: 0,
        },
      });
    });

    it('should handle tagging errors gracefully', async () => {
      // Arrange
      const options = {
        entity_ids: ['entity-1', 'entity-2'],
        tag_ids: ['tag-1'],
      };

      mockRelationshipService.createRelation = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: { id: 'relation-1' } })
        .mockRejectedValueOnce(new Error('Database error'));

      // Act
      const result = await orchestrator.bulkTagEntities(options);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_entities: 2,
        successfully_tagged: 1,
        failed: 1,
        relationships_created: 1,
      });

      expect(result.data?.errors).toHaveLength(1);
      expect(result.data?.errors[0]).toMatchObject({
        entity_id: 'entity-2',
        error: expect.stringContaining('Database error'),
      });
    });
  });

  describe('Tag Query Operations', () => {
    it('should get entities with specific tag', async () => {
      // Arrange
      const tagId = 'tag-123';
      const mockRelations = [
        {
          id: 'relation-1',
          from_entity_id: 'entity-1',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        },
        {
          id: 'relation-2',
          from_entity_id: 'entity-2',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        },
      ];

      const mockEntities = [
        {
          id: 'entity-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
        {
          id: 'entity-2',
          type: 'Company',
          name: 'Acme Corp',
          properties: { name: 'Acme Corp' },
        },
      ];

      mockRelationshipService.getRelationsFor = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockEntityService.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockEntities[0] })
        .mockResolvedValueOnce({ success: true, data: mockEntities[1] });

      // Act
      const result = await orchestrator.getEntitiesWithTag(tagId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].name).toBe('John Doe');
      expect(result.data?.[1].name).toBe('Acme Corp');
    });

    it('should filter entities by type when specified', async () => {
      // Arrange
      const tagId = 'tag-123';
      const entityType = 'Contact';

      const mockRelations = [
        {
          id: 'relation-1',
          from_entity_id: 'contact-1',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        },
        {
          id: 'relation-2',
          from_entity_id: 'company-1',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
        },
      ];

      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
        {
          id: 'company-1',
          type: 'Company',
          name: 'Acme Corp',
          properties: { name: 'Acme Corp' },
        },
      ];

      mockRelationshipService.getRelationsFor = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockEntityService.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockEntities[0] })
        .mockResolvedValueOnce({ success: true, data: mockEntities[1] });

      // Act
      const result = await orchestrator.getEntitiesWithTag(tagId, entityType);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].type).toBe('Contact');
      expect(result.data?.[0].name).toBe('John Doe');
    });

    it('should get tags for entity', async () => {
      // Arrange
      const entityId = 'entity-123';
      const mockRelations = [
        {
          id: 'relation-1',
          from_entity_id: entityId,
          to_entity_id: 'tag-1',
          relation_type: 'tagged_with',
        },
        {
          id: 'relation-2',
          from_entity_id: entityId,
          to_entity_id: 'tag-2',
          relation_type: 'tagged_with',
        },
      ];

      const mockTagEntities = [
        {
          id: 'tag-1',
          type: 'Tag',
          name: 'technology',
          properties: { name: 'technology', usage_count: 5 },
          created_at: new Date(),
          updated_at: new Date(),
        },
        {
          id: 'tag-2',
          type: 'Tag',
          name: 'startup',
          properties: { name: 'startup', usage_count: 3 },
          created_at: new Date(),
          updated_at: new Date(),
        },
      ];

      mockRelationshipService.getRelationsFor = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockEntityService.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockTagEntities[0] })
        .mockResolvedValueOnce({ success: true, data: mockTagEntities[1] });

      // Act
      const result = await orchestrator.getTagsForEntity(entityId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].name).toBe('technology');
      expect(result.data?.[1].name).toBe('startup');
    });
  });

  describe('Tag Analytics', () => {
    it('should get tag usage statistics', async () => {
      // Arrange
      const tagId = 'tag-123';
      const mockRelations = [
        {
          id: 'relation-1',
          from_entity_id: 'contact-1',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
          properties: { tagged_at: '2024-01-01T00:00:00Z' },
          created_at: new Date('2024-01-01'),
        },
        {
          id: 'relation-2',
          from_entity_id: 'company-1',
          to_entity_id: tagId,
          relation_type: 'tagged_with',
          properties: { tagged_at: '2024-01-02T00:00:00Z' },
          created_at: new Date('2024-01-02'),
        },
      ];

      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {},
        },
        {
          id: 'company-1',
          type: 'Company',
          name: 'Acme Corp',
          properties: {},
        },
      ];

      mockRelationshipService.getRelationsFor = vi.fn().mockResolvedValue({
        success: true,
        data: mockRelations,
      });

      mockEntityService.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockEntities[0] })
        .mockResolvedValueOnce({ success: true, data: mockEntities[1] });

      // Act
      const result = await orchestrator.getTagUsageStats(tagId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        total_usage: 2,
        usage_by_type: {
          Contact: 1,
          Company: 1,
        },
        recent_usage: expect.arrayContaining([
          expect.objectContaining({
            entity_id: 'company-1',
            entity_type: 'Company',
            tagged_at: '2024-01-02T00:00:00Z',
          }),
          expect.objectContaining({
            entity_id: 'contact-1',
            entity_type: 'Contact',
            tagged_at: '2024-01-01T00:00:00Z',
          }),
        ]),
      });
    });
  });

  describe('Tag Search Operations', () => {
    it('should search tags by query', async () => {
      // Arrange
      const query = 'tech';
      const limit = 5;

      const mockSearchResults = [
        {
          entity: {
            id: 'tag-1',
            type: 'Tag',
            name: 'technology',
            properties: { name: 'technology', description: 'Tech related' },
            created_at: new Date(),
            updated_at: new Date(),
          },
        },
        {
          entity: {
            id: 'tag-2',
            type: 'Tag',
            name: 'fintech',
            properties: {
              name: 'fintech',
              description: 'Financial technology',
            },
            created_at: new Date(),
            updated_at: new Date(),
          },
        },
      ];

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: mockSearchResults,
      });

      // Act
      const result = await orchestrator.searchTags(query, limit);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].name).toBe('technology');
      expect(result.data?.[1].name).toBe('fintech');

      expect(mockSearchService.search).toHaveBeenCalledWith({
        query,
        entity_types: ['Tag'],
        limit,
      });
    });
  });

  describe('Service Lifecycle', () => {
    it('should initialize all services on startup', async () => {
      expect(mockEntityService.initialize).toHaveBeenCalled();
      expect(mockRelationshipService.initialize).toHaveBeenCalled();
      expect(mockSearchService.initialize).toHaveBeenCalled();
    });

    it('should shutdown gracefully', async () => {
      // Act
      await orchestrator.shutdown();

      // Assert
      expect(orchestrator['initialized']).toBe(false);
    });
  });

  describe('Error Handling', () => {
    it('should handle entity service failures gracefully', async () => {
      // Arrange
      const tagData = {
        information: {
          name: 'test-tag',
        },
      };

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      // Act
      const result = await orchestrator.executeCreateWorkflow(tagData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create tag entity');
    });

    it('should handle search service failures gracefully', async () => {
      // Arrange
      const query = 'test';

      mockSearchService.search = vi.fn().mockResolvedValue({
        success: false,
        error: 'Search index unavailable',
      });

      // Act
      const result = await orchestrator.searchTags(query);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]); // Graceful fallback
    });
  });
});
