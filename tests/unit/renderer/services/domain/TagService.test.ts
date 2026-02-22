/**
 * TagService Unit Tests
 *
 * Tests the TagService domain service layer which wraps window.kg API calls
 * for tag-related operations. Validates that the service correctly uses
 * 'tagged_with' relation type (not the deprecated 'has_tag').
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the logger used by TagService (resolved via renderer path)
vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  default: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock the FrontendLogger imported by logger.ts
vi.mock('../../../../../src/renderer/src/services/FrontendLogger', () => ({
  frontendLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    setOptions: vi.fn(),
  },
}));

import { TagService } from '../../../../../src/renderer/src/services/domain/TagService';

const mockKg = {
  entity: {
    get: vi.fn(),
    getByType: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  relation: {
    create: vi.fn(),
    traverse: vi.fn(),
    findRelations: vi.fn(),
    delete: vi.fn(),
  },
  search: {
    fullText: vi.fn(),
  },
  invoke: vi.fn(),
};

beforeEach(() => {
  vi.restoreAllMocks();
  (globalThis as any).window = { kg: mockKg };

  // Re-assign fresh mocks after restoreAllMocks
  mockKg.entity.get = vi.fn();
  mockKg.entity.getByType = vi.fn();
  mockKg.entity.create = vi.fn();
  mockKg.entity.update = vi.fn();
  mockKg.entity.delete = vi.fn();
  mockKg.relation.create = vi.fn();
  mockKg.relation.traverse = vi.fn();
  mockKg.relation.findRelations = vi.fn();
  mockKg.relation.delete = vi.fn();
  mockKg.search.fullText = vi.fn();
  mockKg.invoke = vi.fn();
});

describe('TagService', () => {
  // ---------------------------------------------------------------------------
  // getById
  // ---------------------------------------------------------------------------
  describe('getById', () => {
    it('should fetch a tag by ID', async () => {
      const mockTag = { id: 'tag-1', name: 'VIP', entity_type: 'Tag' };
      mockKg.entity.get.mockResolvedValue({ success: true, data: mockTag });

      const result = await TagService.getById('tag-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTag);
      expect(mockKg.entity.get).toHaveBeenCalledWith({ id: 'tag-1' });
    });

    it('should return error when API call fails', async () => {
      mockKg.entity.get.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await TagService.getById('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not found');
    });

    it('should handle exceptions gracefully', async () => {
      mockKg.entity.get.mockRejectedValue(new Error('Network error'));

      const result = await TagService.getById('tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });

    it('should return API unavailable when window.kg is missing', async () => {
      (globalThis as any).window = {};

      const result = await TagService.getById('tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not available');
    });
  });

  // ---------------------------------------------------------------------------
  // getAll
  // ---------------------------------------------------------------------------
  describe('getAll', () => {
    it('should fetch all tags with default pagination', async () => {
      const mockTags = [
        { id: 'tag-1', name: 'VIP' },
        { id: 'tag-2', name: 'Lead' },
      ];
      mockKg.entity.getByType.mockResolvedValue({
        success: true,
        data: { entities: mockTags, total: 2 },
      });

      const result = await TagService.getAll();

      expect(result.success).toBe(true);
      expect(result.data?.items).toEqual(mockTags);
      expect(result.data?.total).toBe(2);
      expect(result.data?.hasMore).toBe(false);
      expect(mockKg.entity.getByType).toHaveBeenCalledWith({
        type: 'Tag',
        filters: undefined,
        sort: undefined,
        limit: 100,
        offset: 0,
      });
    });

    it('should pass custom pagination params', async () => {
      mockKg.entity.getByType.mockResolvedValue({
        success: true,
        data: { entities: [], total: 0 },
      });

      await TagService.getAll({ limit: 10, offset: 20 });

      expect(mockKg.entity.getByType).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 10, offset: 20 })
      );
    });

    it('should handle API failure', async () => {
      mockKg.entity.getByType.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await TagService.getAll();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });

    it('should indicate hasMore when more results exist', async () => {
      const mockTags = [{ id: 'tag-1', name: 'VIP' }];
      mockKg.entity.getByType.mockResolvedValue({
        success: true,
        data: { entities: mockTags, total: 50 },
      });

      const result = await TagService.getAll({ limit: 10, offset: 0 });

      expect(result.success).toBe(true);
      expect(result.data?.hasMore).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // getPopular
  // ---------------------------------------------------------------------------
  describe('getPopular', () => {
    it('should fetch popular tags via invoke', async () => {
      const mockTags = [{ id: 'tag-1', name: 'VIP' }];
      mockKg.invoke.mockResolvedValue({ success: true, data: mockTags });

      const result = await TagService.getPopular(10);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTags);
      expect(mockKg.invoke).toHaveBeenCalledWith('tag:list', {
        sort_by: 'usage_count',
        order: 'desc',
        limit: 10,
      });
    });

    it('should use default limit of 20', async () => {
      mockKg.invoke.mockResolvedValue({ success: true, data: [] });

      await TagService.getPopular();

      expect(mockKg.invoke).toHaveBeenCalledWith(
        'tag:list',
        expect.objectContaining({ limit: 20 })
      );
    });
  });

  // ---------------------------------------------------------------------------
  // create
  // ---------------------------------------------------------------------------
  describe('create', () => {
    it('should create a tag with snake_case transformation', async () => {
      const mockTag = { id: 'tag-new', name: 'Important', color: '#ff0000' };
      mockKg.entity.create.mockResolvedValue({ success: true, data: mockTag });

      const result = await TagService.create({
        name: 'Important',
        color: '#ff0000',
      } as any);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTag);
      expect(mockKg.entity.create).toHaveBeenCalledWith({
        type: 'Tag',
        data: expect.objectContaining({ name: 'Important', color: '#ff0000' }),
      });
    });

    it('should return error on API failure', async () => {
      mockKg.entity.create.mockResolvedValue({
        success: false,
        error: 'Duplicate tag',
      });

      const result = await TagService.create({ name: 'Duplicate' } as any);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate tag');
    });
  });

  // ---------------------------------------------------------------------------
  // update
  // ---------------------------------------------------------------------------
  describe('update', () => {
    it('should update a tag with snake_case transformation', async () => {
      const updatedTag = { id: 'tag-1', name: 'Updated' };
      mockKg.entity.update.mockResolvedValue({
        success: true,
        data: updatedTag,
      });

      const result = await TagService.update('tag-1', {
        name: 'Updated',
      } as any);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(updatedTag);
      expect(mockKg.entity.update).toHaveBeenCalledWith({
        id: 'tag-1',
        updates: expect.objectContaining({ name: 'Updated' }),
      });
    });
  });

  // ---------------------------------------------------------------------------
  // delete
  // ---------------------------------------------------------------------------
  describe('delete', () => {
    it('should delete a tag by ID', async () => {
      mockKg.entity.delete.mockResolvedValue({ success: true });

      const result = await TagService.delete('tag-1');

      expect(result.success).toBe(true);
      expect(mockKg.entity.delete).toHaveBeenCalledWith({ id: 'tag-1' });
    });

    it('should return error on delete failure', async () => {
      mockKg.entity.delete.mockResolvedValue({
        success: false,
        error: 'Cannot delete: tag in use',
      });

      const result = await TagService.delete('tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Cannot delete: tag in use');
    });
  });

  // ---------------------------------------------------------------------------
  // search
  // ---------------------------------------------------------------------------
  describe('search', () => {
    it('should search tags by query', async () => {
      const mockResults = [{ id: 'tag-1', name: 'VIP' }];
      mockKg.search.fullText.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const result = await TagService.search('VIP');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockResults);
      expect(mockKg.search.fullText).toHaveBeenCalledWith('VIP', ['Tag']);
    });

    it('should respect limit parameter', async () => {
      const mockResults = [
        { id: 'tag-1', name: 'A' },
        { id: 'tag-2', name: 'B' },
        { id: 'tag-3', name: 'C' },
      ];
      mockKg.search.fullText.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const result = await TagService.search('tag', 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    it('should handle search failure', async () => {
      mockKg.search.fullText.mockResolvedValue({
        success: false,
        error: 'Index unavailable',
      });

      const result = await TagService.search('test');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Index unavailable');
    });
  });

  // ---------------------------------------------------------------------------
  // addToEntity - CRITICAL: must use 'tagged_with' (not 'has_tag')
  // ---------------------------------------------------------------------------
  describe('addToEntity', () => {
    it('should create a relation with type "tagged_with"', async () => {
      mockKg.relation.create.mockResolvedValue({ success: true });

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(true);
      expect(mockKg.relation.create).toHaveBeenCalledWith({
        from: 'entity-1',
        to: 'tag-1',
        type: 'tagged_with',
      });
    });

    it('should NOT use deprecated "has_tag" relation type', async () => {
      mockKg.relation.create.mockResolvedValue({ success: true });

      await TagService.addToEntity('entity-1', 'tag-1');

      const callArgs = mockKg.relation.create.mock.calls[0][0];
      expect(callArgs.type).not.toBe('has_tag');
      expect(callArgs.type).toBe('tagged_with');
    });

    it('should pass entityId as "from" and tagId as "to"', async () => {
      mockKg.relation.create.mockResolvedValue({ success: true });

      await TagService.addToEntity('contact-123', 'tag-456');

      expect(mockKg.relation.create).toHaveBeenCalledWith({
        from: 'contact-123',
        to: 'tag-456',
        type: 'tagged_with',
      });
    });

    it('should return error on API failure', async () => {
      mockKg.relation.create.mockResolvedValue({
        success: false,
        error: 'Relation already exists',
      });

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Relation already exists');
    });

    it('should handle exceptions gracefully', async () => {
      mockKg.relation.create.mockRejectedValue(new Error('Connection lost'));

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Connection lost');
    });
  });

  // ---------------------------------------------------------------------------
  // removeFromEntity - CRITICAL: must use 'tagged_with' (not 'has_tag')
  // ---------------------------------------------------------------------------
  describe('removeFromEntity', () => {
    it('should find relations using "tagged_with" relation type', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: true,
        data: [{ id: 'rel-1', to_entity_id: 'tag-1' }],
      });
      mockKg.relation.delete.mockResolvedValue({ success: true });

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(true);
      expect(mockKg.relation.findRelations).toHaveBeenCalledWith({
        fromEntityId: 'entity-1',
        relationType: 'tagged_with',
      });
    });

    it('should NOT use deprecated "has_tag" when finding relations', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: true,
        data: [{ id: 'rel-1', to_entity_id: 'tag-1' }],
      });
      mockKg.relation.delete.mockResolvedValue({ success: true });

      await TagService.removeFromEntity('entity-1', 'tag-1');

      const callArgs = mockKg.relation.findRelations.mock.calls[0][0];
      expect(callArgs.relationType).not.toBe('has_tag');
      expect(callArgs.relationType).toBe('tagged_with');
    });

    it('should delete the correct relation matching the tagId', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: true,
        data: [
          { id: 'rel-1', to_entity_id: 'tag-other' },
          { id: 'rel-2', to_entity_id: 'tag-target' },
          { id: 'rel-3', to_entity_id: 'tag-another' },
        ],
      });
      mockKg.relation.delete.mockResolvedValue({ success: true });

      const result = await TagService.removeFromEntity(
        'entity-1',
        'tag-target'
      );

      expect(result.success).toBe(true);
      expect(mockKg.relation.delete).toHaveBeenCalledWith('rel-2');
    });

    it('should return error when tag relation is not found', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: true,
        data: [{ id: 'rel-1', to_entity_id: 'tag-other' }],
      });

      const result = await TagService.removeFromEntity(
        'entity-1',
        'tag-nonexistent'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Tag relation not found');
      expect(mockKg.relation.delete).not.toHaveBeenCalled();
    });

    it('should return error when findRelations fails', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: false,
        error: 'Query failed',
      });

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Query failed');
    });

    it('should return error when relation delete fails', async () => {
      mockKg.relation.findRelations.mockResolvedValue({
        success: true,
        data: [{ id: 'rel-1', to_entity_id: 'tag-1' }],
      });
      mockKg.relation.delete.mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Delete failed');
    });

    it('should handle exceptions gracefully', async () => {
      mockKg.relation.findRelations.mockRejectedValue(
        new Error('Network error')
      );

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });
  });

  // ---------------------------------------------------------------------------
  // getForEntity - CRITICAL: must use 'tagged_with' (not 'has_tag')
  // ---------------------------------------------------------------------------
  describe('getForEntity', () => {
    it('should traverse using "tagged_with" relation type', async () => {
      const mockTags = [
        { id: 'tag-1', name: 'VIP' },
        { id: 'tag-2', name: 'Lead' },
      ];
      mockKg.relation.traverse.mockResolvedValue({
        success: true,
        data: mockTags,
      });

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTags);
      expect(mockKg.relation.traverse).toHaveBeenCalledWith('entity-1', {
        depth: 1,
        relation_type: 'tagged_with',
        direction: 'outgoing',
      });
    });

    it('should NOT use deprecated "has_tag" relation type', async () => {
      mockKg.relation.traverse.mockResolvedValue({
        success: true,
        data: [],
      });

      await TagService.getForEntity('entity-1');

      const callArgs = mockKg.relation.traverse.mock.calls[0][1];
      expect(callArgs.relation_type).not.toBe('has_tag');
      expect(callArgs.relation_type).toBe('tagged_with');
    });

    it('should traverse with depth 1 and outgoing direction', async () => {
      mockKg.relation.traverse.mockResolvedValue({
        success: true,
        data: [],
      });

      await TagService.getForEntity('entity-1');

      expect(mockKg.relation.traverse).toHaveBeenCalledWith(
        'entity-1',
        expect.objectContaining({
          depth: 1,
          direction: 'outgoing',
        })
      );
    });

    it('should handle API failure', async () => {
      mockKg.relation.traverse.mockResolvedValue({
        success: false,
        error: 'Traversal failed',
      });

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Traversal failed');
    });

    it('should handle exceptions gracefully', async () => {
      mockKg.relation.traverse.mockRejectedValue(new Error('Timeout'));

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Timeout');
    });

    it('should return API unavailable when window.kg is missing', async () => {
      (globalThis as any).window = {};

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not available');
    });
  });

  // ---------------------------------------------------------------------------
  // getClusters
  // ---------------------------------------------------------------------------
  describe('getClusters', () => {
    it('should invoke tag:getClusters with parameters', async () => {
      const mockClusters = [
        {
          clusterId: 'c1',
          name: 'Sales',
          tags: [],
          entityCount: 5,
          score: 0.9,
        },
      ];
      mockKg.invoke.mockResolvedValue({ success: true, data: mockClusters });

      const result = await TagService.getClusters({
        entityType: 'Contact',
        minClusterSize: 3,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockClusters);
      expect(mockKg.invoke).toHaveBeenCalledWith('tag:getClusters', {
        entity_type: 'Contact',
        min_cluster_size: 3,
      });
    });

    it('should use default minClusterSize of 2', async () => {
      mockKg.invoke.mockResolvedValue({ success: true, data: [] });

      await TagService.getClusters();

      expect(mockKg.invoke).toHaveBeenCalledWith('tag:getClusters', {
        entity_type: undefined,
        min_cluster_size: 2,
      });
    });
  });

  // ---------------------------------------------------------------------------
  // getRecommendations
  // ---------------------------------------------------------------------------
  describe('getRecommendations', () => {
    it('should invoke tag:getRecommendations with entity ID', async () => {
      const mockRecs = [
        {
          tag: { id: 'tag-1', name: 'VIP' },
          confidence: 0.85,
          reason: 'Similar contacts',
        },
      ];
      mockKg.invoke.mockResolvedValue({ success: true, data: mockRecs });

      const result = await TagService.getRecommendations('entity-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRecs);
      expect(mockKg.invoke).toHaveBeenCalledWith('tag:getRecommendations', {
        entity_id: 'entity-1',
      });
    });

    it('should handle failure', async () => {
      mockKg.invoke.mockResolvedValue({
        success: false,
        error: 'AI unavailable',
      });

      const result = await TagService.getRecommendations('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('AI unavailable');
    });
  });

  // ---------------------------------------------------------------------------
  // merge
  // ---------------------------------------------------------------------------
  describe('merge', () => {
    it('should invoke tag:merge with primary and duplicate IDs', async () => {
      mockKg.invoke.mockResolvedValue({
        success: true,
        data: { merged: 2 },
      });

      const result = await TagService.merge('tag-primary', [
        'tag-dup1',
        'tag-dup2',
      ]);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ merged: 2 });
      expect(mockKg.invoke).toHaveBeenCalledWith('tag:merge', {
        primary_tag_id: 'tag-primary',
        duplicate_tag_ids: ['tag-dup1', 'tag-dup2'],
      });
    });

    it('should fallback to duplicateTagIds length when merged count missing', async () => {
      mockKg.invoke.mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await TagService.merge('tag-primary', [
        'tag-dup1',
        'tag-dup2',
        'tag-dup3',
      ]);

      expect(result.success).toBe(true);
      expect(result.data?.merged).toBe(3);
    });

    it('should handle merge failure', async () => {
      mockKg.invoke.mockResolvedValue({
        success: false,
        error: 'Merge conflict',
      });

      const result = await TagService.merge('tag-1', ['tag-2']);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Merge conflict');
    });
  });

  // ---------------------------------------------------------------------------
  // API unavailability (cross-cutting concern)
  // ---------------------------------------------------------------------------
  describe('API unavailability', () => {
    const methodsToTest = [
      { name: 'getById', call: (svc: any) => svc.getById('id') },
      { name: 'getAll', call: (svc: any) => svc.getAll() },
      { name: 'getPopular', call: (svc: any) => svc.getPopular() },
      {
        name: 'create',
        call: (svc: any) => svc.create({ name: 'Test' }),
      },
      {
        name: 'update',
        call: (svc: any) => svc.update('id', { name: 'New' }),
      },
      { name: 'delete', call: (svc: any) => svc.delete('id') },
      { name: 'search', call: (svc: any) => svc.search('query') },
      {
        name: 'addToEntity',
        call: (svc: any) => svc.addToEntity('e', 't'),
      },
      {
        name: 'removeFromEntity',
        call: (svc: any) => svc.removeFromEntity('e', 't'),
      },
      {
        name: 'getForEntity',
        call: (svc: any) => svc.getForEntity('e'),
      },
      { name: 'getClusters', call: (svc: any) => svc.getClusters() },
      {
        name: 'getRecommendations',
        call: (svc: any) => svc.getRecommendations('e'),
      },
      { name: 'merge', call: (svc: any) => svc.merge('p', ['d']) },
    ];

    it.each(methodsToTest)(
      '$name should return API unavailable error when window.kg is missing',
      async ({ call }) => {
        (globalThis as any).window = {};

        const result = await call(TagService);

        expect(result.success).toBe(false);
        expect(result.error).toContain('not available');
      }
    );
  });
});
