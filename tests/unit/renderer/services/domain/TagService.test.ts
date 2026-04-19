/**
 * TagService Unit Tests
 *
 * Tests the TagService domain service layer which delegates to the typed
 * IPC client (tagClient) for tag operations. Validates behavior, error
 * handling, and correct parameter passing.
 *
 * Architecture Correction Step 4.0: tests now mock tagClient (the typed
 * IPC client) instead of window.kg internals.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the logger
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

vi.mock('../../../../../src/renderer/src/services/FrontendLogger', () => ({
  frontendLogger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    setOptions: vi.fn(),
  },
}));

// Mock the typed IPC client — the actual dependency boundary
const mockTagClient = vi.hoisted(() => ({
  getById: vi.fn(),
  getAll: vi.fn(),
  getPopular: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  search: vi.fn(),
  addToEntity: vi.fn(),
  removeFromEntity: vi.fn(),
  getForEntity: vi.fn(),
  getClusters: vi.fn(),
  getRecommendations: vi.fn(),
  merge: vi.fn(),
  list: vi.fn(),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  tagClient: mockTagClient,
}));

import { TagService } from '../../../../../src/renderer/src/services/domain/TagService';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TagService', () => {
  // ---------------------------------------------------------------------------
  // getById
  // ---------------------------------------------------------------------------
  describe('getById', () => {
    it('should fetch a tag by ID', async () => {
      const mockTag = { id: 'tag-1', name: 'VIP', entity_type: 'Tag' };
      mockTagClient.getById.mockResolvedValue({ success: true, data: mockTag });

      const result = await TagService.getById('tag-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTag);
      expect(mockTagClient.getById).toHaveBeenCalledWith('tag-1');
    });

    it('should return error when API call fails', async () => {
      mockTagClient.getById.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await TagService.getById('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not found');
    });

    it('should handle exceptions gracefully', async () => {
      mockTagClient.getById.mockRejectedValue(new Error('Network error'));

      const result = await TagService.getById('tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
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
      mockTagClient.getAll.mockResolvedValue({
        success: true,
        data: { entities: mockTags, total: 2 },
      });

      const result = await TagService.getAll();

      expect(result.success).toBe(true);
      expect(result.data?.items).toEqual(mockTags);
      expect(result.data?.total).toBe(2);
      expect(result.data?.hasMore).toBe(false);
    });

    it('should pass custom pagination params', async () => {
      mockTagClient.getAll.mockResolvedValue({
        success: true,
        data: { entities: [], total: 0 },
      });

      await TagService.getAll({ limit: 10, offset: 20 });

      expect(mockTagClient.getAll).toHaveBeenCalledWith({
        limit: 10,
        offset: 20,
      });
    });

    it('should handle API failure', async () => {
      mockTagClient.getAll.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await TagService.getAll();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });

    it('should indicate hasMore when more results exist', async () => {
      const mockTags = [{ id: 'tag-1', name: 'VIP' }];
      mockTagClient.getAll.mockResolvedValue({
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
    it('should fetch popular tags', async () => {
      const mockTags = [{ id: 'tag-1', name: 'VIP' }];
      mockTagClient.getPopular.mockResolvedValue({
        success: true,
        data: mockTags,
      });

      const result = await TagService.getPopular(10);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTags);
      expect(mockTagClient.getPopular).toHaveBeenCalledWith(10);
    });

    it('should pass undefined when no limit', async () => {
      mockTagClient.getPopular.mockResolvedValue({ success: true, data: [] });

      await TagService.getPopular();

      expect(mockTagClient.getPopular).toHaveBeenCalledWith(undefined);
    });
  });

  // ---------------------------------------------------------------------------
  // create
  // ---------------------------------------------------------------------------
  describe('create', () => {
    it('should create a tag', async () => {
      const mockTag = { id: 'tag-new', name: 'Important', color: '#ff0000' };
      mockTagClient.create.mockResolvedValue({ success: true, data: mockTag });

      const result = await TagService.create({
        name: 'Important',
        color: '#ff0000',
      } as any);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTag);
      expect(mockTagClient.create).toHaveBeenCalledWith({
        name: 'Important',
        color: '#ff0000',
      });
    });

    it('should return error on API failure', async () => {
      mockTagClient.create.mockResolvedValue({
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
    it('should update a tag', async () => {
      const updatedTag = { id: 'tag-1', name: 'Updated' };
      mockTagClient.update.mockResolvedValue({
        success: true,
        data: updatedTag,
      });

      const result = await TagService.update('tag-1', {
        name: 'Updated',
      } as any);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(updatedTag);
      expect(mockTagClient.update).toHaveBeenCalledWith({
        id: 'tag-1',
        data: { name: 'Updated' },
      });
    });
  });

  // ---------------------------------------------------------------------------
  // delete
  // ---------------------------------------------------------------------------
  describe('delete', () => {
    it('should delete a tag by ID', async () => {
      mockTagClient.delete.mockResolvedValue({ success: true });

      const result = await TagService.delete('tag-1');

      expect(result.success).toBe(true);
      expect(mockTagClient.delete).toHaveBeenCalledWith('tag-1');
    });

    it('should return error on delete failure', async () => {
      mockTagClient.delete.mockResolvedValue({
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
      mockTagClient.search.mockResolvedValue({
        success: true,
        data: mockResults,
      });

      const result = await TagService.search('VIP');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockResults);
      expect(mockTagClient.search).toHaveBeenCalledWith({
        query: 'VIP',
        limit: undefined,
      });
    });

    it('should pass limit parameter', async () => {
      mockTagClient.search.mockResolvedValue({
        success: true,
        data: [],
      });

      await TagService.search('tag', 2);

      expect(mockTagClient.search).toHaveBeenCalledWith({
        query: 'tag',
        limit: 2,
      });
    });

    it('should handle search failure', async () => {
      mockTagClient.search.mockResolvedValue({
        success: false,
        error: 'Index unavailable',
      });

      const result = await TagService.search('test');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Index unavailable');
    });
  });

  // ---------------------------------------------------------------------------
  // addToEntity - delegates to tagClient.addToEntity
  // ---------------------------------------------------------------------------
  describe('addToEntity', () => {
    it('should add tag to entity', async () => {
      mockTagClient.addToEntity.mockResolvedValue({ success: true });

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(true);
      expect(mockTagClient.addToEntity).toHaveBeenCalledWith({
        entityId: 'entity-1',
        tagId: 'tag-1',
      });
    });

    it('should return error on API failure', async () => {
      mockTagClient.addToEntity.mockResolvedValue({
        success: false,
        error: 'Relation already exists',
      });

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Relation already exists');
    });

    it('should handle exceptions gracefully', async () => {
      mockTagClient.addToEntity.mockRejectedValue(new Error('Connection lost'));

      const result = await TagService.addToEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Connection lost');
    });
  });

  // ---------------------------------------------------------------------------
  // removeFromEntity - delegates to tagClient.removeFromEntity
  // ---------------------------------------------------------------------------
  describe('removeFromEntity', () => {
    it('should remove tag from entity', async () => {
      mockTagClient.removeFromEntity.mockResolvedValue({ success: true });

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(true);
      expect(mockTagClient.removeFromEntity).toHaveBeenCalledWith({
        entityId: 'entity-1',
        tagId: 'tag-1',
      });
    });

    it('should return error on failure', async () => {
      mockTagClient.removeFromEntity.mockResolvedValue({
        success: false,
        error: 'Tag relation not found',
      });

      const result = await TagService.removeFromEntity(
        'entity-1',
        'tag-nonexistent'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Tag relation not found');
    });

    it('should handle exceptions gracefully', async () => {
      mockTagClient.removeFromEntity.mockRejectedValue(
        new Error('Network error')
      );

      const result = await TagService.removeFromEntity('entity-1', 'tag-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });
  });

  // ---------------------------------------------------------------------------
  // getForEntity - delegates to tagClient.getForEntity
  // ---------------------------------------------------------------------------
  describe('getForEntity', () => {
    it('should get tags for entity', async () => {
      const mockTags = [
        { id: 'tag-1', name: 'VIP' },
        { id: 'tag-2', name: 'Lead' },
      ];
      mockTagClient.getForEntity.mockResolvedValue({
        success: true,
        data: mockTags,
      });

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockTags);
      expect(mockTagClient.getForEntity).toHaveBeenCalledWith('entity-1');
    });

    it('should handle API failure', async () => {
      mockTagClient.getForEntity.mockResolvedValue({
        success: false,
        error: 'Traversal failed',
      });

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Traversal failed');
    });

    it('should handle exceptions gracefully', async () => {
      mockTagClient.getForEntity.mockRejectedValue(new Error('Timeout'));

      const result = await TagService.getForEntity('entity-1');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Timeout');
    });
  });

  // ---------------------------------------------------------------------------
  // getClusters
  // ---------------------------------------------------------------------------
  describe('getClusters', () => {
    it('should get tag clusters with parameters', async () => {
      const mockClusters = [
        {
          clusterId: 'c1',
          name: 'Sales',
          tags: [],
          entityCount: 5,
          score: 0.9,
        },
      ];
      mockTagClient.getClusters.mockResolvedValue({
        success: true,
        data: mockClusters,
      });

      const result = await TagService.getClusters({
        entityType: 'Contact',
        minClusterSize: 3,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockClusters);
      expect(mockTagClient.getClusters).toHaveBeenCalledWith({
        entityType: 'Contact',
        minClusterSize: 3,
      });
    });

    it('should pass undefined params when not provided', async () => {
      mockTagClient.getClusters.mockResolvedValue({ success: true, data: [] });

      await TagService.getClusters();

      expect(mockTagClient.getClusters).toHaveBeenCalledWith(undefined);
    });
  });

  // ---------------------------------------------------------------------------
  // getRecommendations
  // ---------------------------------------------------------------------------
  describe('getRecommendations', () => {
    it('should get tag recommendations for entity', async () => {
      const mockRecs = [
        {
          tag: { id: 'tag-1', name: 'VIP' },
          confidence: 0.85,
          reason: 'Similar contacts',
        },
      ];
      mockTagClient.getRecommendations.mockResolvedValue({
        success: true,
        data: mockRecs,
      });

      const result = await TagService.getRecommendations('entity-1');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockRecs);
      expect(mockTagClient.getRecommendations).toHaveBeenCalledWith('entity-1');
    });

    it('should handle failure', async () => {
      mockTagClient.getRecommendations.mockResolvedValue({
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
    it('should merge tags with primary and duplicate IDs', async () => {
      mockTagClient.merge.mockResolvedValue({
        success: true,
        data: { merged: 2 },
      });

      const result = await TagService.merge('tag-primary', [
        'tag-dup1',
        'tag-dup2',
      ]);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ merged: 2 });
      expect(mockTagClient.merge).toHaveBeenCalledWith({
        primaryTagId: 'tag-primary',
        duplicateTagIds: ['tag-dup1', 'tag-dup2'],
      });
    });

    it('should handle merge failure', async () => {
      mockTagClient.merge.mockResolvedValue({
        success: false,
        error: 'Merge conflict',
      });

      const result = await TagService.merge('tag-1', ['tag-2']);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Merge conflict');
    });
  });
});
