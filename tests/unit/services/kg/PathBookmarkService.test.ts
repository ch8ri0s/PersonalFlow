/**
 * PathBookmarkService Unit Tests
 *
 * Story 3-9: Save Relationship Paths
 * Tests for path bookmarking service functionality
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock logger before imports
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

import { PathBookmarkService } from '../../../../src/services/kg/PathBookmarkService';
import type { Entity } from '../../../../src/types/kg/entity.types';
import type { ServiceResult } from '../../../../src/types/services';

// Mock dependencies
const mockEntityService = {
  createEntity: vi.fn(),
  getEntity: vi.fn(),
  updateEntity: vi.fn(),
  deleteEntity: vi.fn(),
  queryEntities: vi.fn(),
  exists: vi.fn(),
  batchGet: vi.fn(),
};

const mockRelationshipService = {
  createRelation: vi.fn().mockImplementation((options) => {
    if (typeof options === 'string') {
      throw new Error(
        'createRelation expects CreateRelationOptions object, not positional args'
      );
    }
    return Promise.resolve({ success: true });
  }),
  deleteRelation: vi.fn(),
  getRelationsByEntity: vi.fn(),
};

describe('PathBookmarkService', () => {
  let service: PathBookmarkService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PathBookmarkService(
      mockEntityService as any,
      mockRelationshipService as any
    );
  });

  describe('savePath', () => {
    it('should save a path with valid entity IDs', async () => {
      const path = ['entity-1', 'entity-2', 'entity-3'];
      const mockSavedPath: Partial<Entity> = {
        id: 'saved-path-1',
        type: 'SavedPath',
        properties: {
          path_json: JSON.stringify(path),
          start_entity_id: 'entity-1',
          end_entity_id: 'entity-3',
          saved_at: expect.any(String),
          is_valid: true,
        },
      };

      // Mock entity existence checks
      mockEntityService.exists.mockResolvedValue(true);
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'Alice' },
          { id: 'entity-2', type: 'Company', name: 'Acme Corp' },
          { id: 'entity-3', type: 'Contact', name: 'Bob' },
        ],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: mockSavedPath,
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.savePath(path);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'SavedPath',
        expect.objectContaining({
          path_json: JSON.stringify(path),
          start_entity_id: 'entity-1',
          end_entity_id: 'entity-3',
          is_valid: true,
        })
      );
    });

    it('should save a path with optional name', async () => {
      const path = ['entity-1', 'entity-2'];
      const name = 'Path to CEO';

      mockEntityService.exists.mockResolvedValue(true);
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'Alice' },
          { id: 'entity-2', type: 'Contact', name: 'CEO' },
        ],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: { id: 'saved-path-1', type: 'SavedPath' },
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.savePath(path, name);

      expect(result.success).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'SavedPath',
        expect.objectContaining({
          name: 'Path to CEO',
        })
      );
    });

    it('should reject path with less than 2 entities', async () => {
      const result = await service.savePath(['entity-1']);

      expect(result.success).toBe(false);
      expect(result.error).toContain('at least 2');
    });

    it('should reject path with non-existent entities', async () => {
      const path = ['entity-1', 'entity-2', 'entity-3'];

      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'Alice' },
          // entity-2 doesn't exist
          { id: 'entity-3', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.savePath(path);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should create relations to start and end entities', async () => {
      const path = ['entity-1', 'entity-2', 'entity-3'];

      mockEntityService.exists.mockResolvedValue(true);
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'entity-1', type: 'Contact', name: 'Alice' },
          { id: 'entity-2', type: 'Company', name: 'Acme' },
          { id: 'entity-3', type: 'Contact', name: 'Bob' },
        ],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: { id: 'saved-path-1', type: 'SavedPath' },
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
      });

      await service.savePath(path);

      // Should create path_starts_at and path_ends_at relations
      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(2);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'saved-path-1',
          to: 'entity-1',
          type: 'path_starts_at',
          properties: expect.any(Object),
        })
      );
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'saved-path-1',
          to: 'entity-3',
          type: 'path_ends_at',
          properties: expect.any(Object),
        })
      );
    });
  });

  describe('getSavedPaths', () => {
    it('should return all saved paths', async () => {
      const mockPaths = [
        {
          id: 'path-1',
          type: 'SavedPath',
          properties: {
            path_json: '["e1","e2"]',
            start_entity_id: 'e1',
            end_entity_id: 'e2',
            saved_at: '2026-01-01T00:00:00Z',
            is_valid: true,
          },
        },
        {
          id: 'path-2',
          type: 'SavedPath',
          properties: {
            path_json: '["e3","e4","e5"]',
            start_entity_id: 'e3',
            end_entity_id: 'e5',
            saved_at: '2026-01-02T00:00:00Z',
            is_valid: true,
            name: 'Important path',
          },
        },
      ];

      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: mockPaths, total: 2 },
      });

      // Mock endpoint entity lookups
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e2', type: 'Contact', name: 'Bob' },
          { id: 'e3', type: 'Contact', name: 'Carol' },
          { id: 'e5', type: 'Contact', name: 'Dan' },
        ],
      });

      const result = await service.getSavedPaths();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(mockEntityService.queryEntities).toHaveBeenCalledWith(
        { type: 'SavedPath' },
        expect.any(Object)
      );
    });

    it('should return empty array when no paths saved', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [], total: 0 },
      });

      const result = await service.getSavedPaths();

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('getSavedPath', () => {
    it('should return a specific saved path with full details', async () => {
      const mockPath = {
        id: 'path-1',
        type: 'SavedPath',
        properties: {
          path_json: '["e1","e2","e3"]',
          start_entity_id: 'e1',
          end_entity_id: 'e3',
          saved_at: '2026-01-01T00:00:00Z',
          is_valid: true,
          name: 'My Path',
        },
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: mockPath,
      });

      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e2', type: 'Company', name: 'Acme' },
          { id: 'e3', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.getSavedPath('path-1');

      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('My Path');
      expect(result.data?.path).toEqual(['e1', 'e2', 'e3']);
      expect(result.data?.startEntity).toEqual({
        id: 'e1',
        type: 'Contact',
        name: 'Alice',
      });
      expect(result.data?.endEntity).toEqual({
        id: 'e3',
        type: 'Contact',
        name: 'Bob',
      });
    });

    it('should return error for non-existent path', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await service.getSavedPath('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('deleteSavedPath', () => {
    it('should delete a saved path', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'path-1', type: 'SavedPath' },
      });
      mockEntityService.deleteEntity.mockResolvedValue({
        success: true,
        data: { deleted: true },
      });

      const result = await service.deleteSavedPath('path-1');

      expect(result.success).toBe(true);
      expect(mockEntityService.deleteEntity).toHaveBeenCalledWith('path-1');
    });

    it('should return error for non-existent path', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await service.deleteSavedPath('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('validatePath', () => {
    it('should return valid for path with all existing entities', async () => {
      const mockPath = {
        id: 'path-1',
        type: 'SavedPath',
        properties: {
          path_json: '["e1","e2","e3"]',
          is_valid: true,
        },
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: mockPath,
      });

      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e2', type: 'Company', name: 'Acme' },
          { id: 'e3', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.validatePath('path-1');

      expect(result.success).toBe(true);
      expect(result.data?.isValid).toBe(true);
      expect(result.data?.brokenEntityIds).toEqual([]);
    });

    it('should detect broken path when entity is deleted', async () => {
      const mockPath = {
        id: 'path-1',
        type: 'SavedPath',
        properties: {
          path_json: '["e1","e2","e3"]',
          is_valid: true,
        },
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: mockPath,
      });

      // e2 is deleted
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e3', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.validatePath('path-1');

      expect(result.success).toBe(true);
      expect(result.data?.isValid).toBe(false);
      expect(result.data?.brokenEntityIds).toContain('e2');
    });

    it('should update path is_valid flag when validation fails', async () => {
      const mockPath = {
        id: 'path-1',
        type: 'SavedPath',
        properties: {
          path_json: '["e1","e2"]',
          is_valid: true, // Currently marked valid
        },
      };

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: mockPath,
      });

      // e2 is deleted
      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [{ id: 'e1', type: 'Contact', name: 'Alice' }],
      });

      mockEntityService.updateEntity.mockResolvedValue({ success: true });

      await service.validatePath('path-1');

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'path-1',
        expect.objectContaining({
          is_valid: false,
          broken_entity_ids_json: expect.any(String),
        })
      );
    });
  });

  describe('updateSavedPath', () => {
    it('should update path name', async () => {
      // First call for existence check
      mockEntityService.getEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'path-1',
            type: 'SavedPath',
            properties: {
              name: 'Old Name',
              path_json: '["e1","e2"]',
              start_entity_id: 'e1',
              end_entity_id: 'e2',
              saved_at: '2026-01-01T00:00:00Z',
              is_valid: true,
            },
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
        // Second call for getSavedPath after update
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'path-1',
            type: 'SavedPath',
            properties: {
              name: 'New Name',
              path_json: '["e1","e2"]',
              start_entity_id: 'e1',
              end_entity_id: 'e2',
              saved_at: '2026-01-01T00:00:00Z',
              is_valid: true,
            },
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'path-1',
          type: 'SavedPath',
          properties: { name: 'New Name' },
        },
      });

      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e2', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.updateSavedPath('path-1', {
        name: 'New Name',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'path-1',
        expect.objectContaining({ name: 'New Name' })
      );
    });

    it('should update path notes', async () => {
      // First call for existence check
      mockEntityService.getEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'path-1',
            type: 'SavedPath',
            properties: {
              path_json: '["e1","e2"]',
              start_entity_id: 'e1',
              end_entity_id: 'e2',
              saved_at: '2026-01-01T00:00:00Z',
              is_valid: true,
            },
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        })
        // Second call for getSavedPath after update
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'path-1',
            type: 'SavedPath',
            properties: {
              notes: 'Important connection',
              path_json: '["e1","e2"]',
              start_entity_id: 'e1',
              end_entity_id: 'e2',
              saved_at: '2026-01-01T00:00:00Z',
              is_valid: true,
            },
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'path-1',
          type: 'SavedPath',
          properties: { notes: 'Important connection' },
        },
      });

      mockEntityService.batchGet.mockResolvedValue({
        success: true,
        data: [
          { id: 'e1', type: 'Contact', name: 'Alice' },
          { id: 'e2', type: 'Contact', name: 'Bob' },
        ],
      });

      const result = await service.updateSavedPath('path-1', {
        notes: 'Important connection',
      });

      expect(result.success).toBe(true);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'path-1',
        expect.objectContaining({ notes: 'Important connection' })
      );
    });
  });
});
