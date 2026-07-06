/**
 * Relation IPC Handlers Unit Tests
 * Tests for relationship IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerRelationHandlers } from '../../../src/electron/handlers/migrated/relationHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Relation IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgRelationshipService: {
        createRelation: vi.fn(),
        deleteRelation: vi.fn(),
        traverseRelations: vi.fn(),
        getEntityNetwork: vi.fn(),
        getBatchRelationships: vi.fn(),
        queryRelations: vi.fn(),
        getGraphEdges: vi.fn(),
      },
    } as any;

    // Register handlers
    registerRelationHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register kg:relation:create handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:create',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:get handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:get',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 500,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:delete handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:delete',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:traverse handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:traverse',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:network handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:network',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:getBatch handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:getBatch',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 50,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:query handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:query',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 200,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register kg:relation:getGraphEdges handler', () => {
      expect(factory.register).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: 'kg:relation:getGraphEdges',
          schema: expect.any(Object),
          rateLimit: expect.objectContaining({
            maxRequests: 100,
            windowMs: 60000,
          }),
          handler: expect.any(Function),
        })
      );
    });

    it('should register exactly 8 handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(8);
    });
  });

  describe('kg:relation:create Handler', () => {
    it('should create relation with valid data', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'rel-123',
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'has_email',
          properties: { is_primary: true },
          confidence: 1.0,
        },
      };

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:create');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: 'has_email',
        properties: { is_primary: true },
      });

      expect(result).toEqual(mockResult);
      // Handler calls service with options object
      expect(
        mockServices.kgRelationshipService!.createRelation
      ).toHaveBeenCalledWith({
        from: 'entity-1',
        to: 'entity-2',
        type: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should throw error when service not available', async () => {
      const handlerWithoutService =
        registeredHandlers.get('kg:relation:create');
      const servicesWithoutRelation = {} as Services;

      factory = {
        register: vi.fn((config) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;

      registerRelationHandlers(factory, servicesWithoutRelation);

      const handler = registeredHandlers.get('kg:relation:create');

      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        type: 'has_email',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'Relationship service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle relation creation with empty properties', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'rel-124',
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'works_at',
        },
      };

      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:create');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        type: 'works_at',
      });

      expect(result).toEqual(mockResult);
    });
  });

  describe('kg:relation:get Handler', () => {
    it('should query relations between entities', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'rel-1',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-2',
            type: 'has_email',
          },
          {
            id: 'rel-2',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-3',
            type: 'has_phone',
          },
        ],
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:get');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.queryRelations
      ).toHaveBeenCalledWith({
        from_entity_id: 'entity-1',
        to_entity_id: undefined,
        relation_type: undefined,
      });
    });

    it('should query relations with type filter', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'rel-1',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-2',
            type: 'has_email',
          },
        ],
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:get');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        relation_type: 'has_email',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.queryRelations
      ).toHaveBeenCalledWith({
        from_entity_id: 'entity-1',
        to_entity_id: undefined,
        relation_type: 'has_email',
      });
    });

    it('should query relations between two specific entities', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'rel-1',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-2',
            type: 'has_email',
          },
        ],
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:get');
      const result = await handler.handler({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.queryRelations
      ).toHaveBeenCalledWith({
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
        relation_type: undefined,
      });
    });
  });

  describe('kg:relation:getGraphEdges Handler', () => {
    it('should fetch graph edges for the given entity ids', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'rel-1',
            from_entity_id: 'entity-1',
            to_entity_id: 'entity-2',
            relation_type: 'works_at',
            properties: {},
          },
        ],
      };

      mockServices.kgRelationshipService!.getGraphEdges = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      const result = await handler.handler({
        entity_ids: ['entity-1', 'entity-2'],
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getGraphEdges
      ).toHaveBeenCalledWith(['entity-1', 'entity-2'], undefined);
    });

    it('should pass an explicit limit through to the service', async () => {
      const mockResult = { success: true, data: [] };
      mockServices.kgRelationshipService!.getGraphEdges = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      await handler.handler({ entity_ids: ['entity-1'], limit: 50 });

      expect(
        mockServices.kgRelationshipService!.getGraphEdges
      ).toHaveBeenCalledWith(['entity-1'], 50);
    });

    it('should throw error when service not available', async () => {
      const servicesWithoutRelation = {} as Services;

      factory = {
        register: vi.fn((config) => {
          registeredHandlers.set(config.channel, config);
        }),
      } as any;

      registerRelationHandlers(factory, servicesWithoutRelation);

      const handler = registeredHandlers.get('kg:relation:getGraphEdges');
      const result = await handler.handler({ entity_ids: ['entity-1'] });

      expect(result).toMatchObject({
        success: false,
        error: 'Relationship service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:relation:delete Handler', () => {
    it('should delete relation by id', async () => {
      const mockResult = { success: true, data: true };

      mockServices.kgRelationshipService!.deleteRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:delete');
      const result = await handler.handler({ id: 'rel-123' });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.deleteRelation
      ).toHaveBeenCalledWith('rel-123');
    });

    it('should handle deletion of non-existent relation', async () => {
      const mockResult = { success: false, error: 'Relation not found' };

      mockServices.kgRelationshipService!.deleteRelation = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:delete');
      const result = await handler.handler({ id: 'non-existent' });

      expect(result).toEqual(mockResult);
    });
  });

  describe('kg:relation:traverse Handler', () => {
    it('should traverse relations from entity', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [
            ['entity-1', 'entity-2'],
            ['entity-1', 'entity-3', 'entity-4'],
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-3',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 2, undefined, undefined);
    });

    it('should traverse with relation type filter', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [['entity-1', 'entity-2']],
          relations: [{ id: 'rel-1', type: 'has_email' }],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 1,
        relation_type: 'has_email',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 1, 'has_email', undefined);
    });

    it('should traverse with direction filter', async () => {
      const mockResult = {
        success: true,
        data: {
          paths: [],
          relations: [],
        },
      };

      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:traverse');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
        direction: 'outgoing',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.traverseRelations
      ).toHaveBeenCalledWith('entity-1', 2, undefined, 'outgoing');
    });
  });

  describe('kg:relation:network Handler', () => {
    it('should get entity network', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [
            { id: 'entity-2', type: 'Email', name: 'john@example.com' },
            { id: 'entity-3', type: 'Phone', name: '+1234567890' },
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-3',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 1,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 1, undefined);
    });

    it('should get network with default depth', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [],
          relations: [],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', undefined, undefined);
    });

    it('should get deep network', async () => {
      const mockResult = {
        success: true,
        data: {
          entity_id: 'entity-1',
          entities: [
            { id: 'entity-2', type: 'Contact' },
            { id: 'entity-3', type: 'Company' },
            { id: 'entity-4', type: 'Contact' },
          ],
          relations: [
            {
              id: 'rel-1',
              from_entity_id: 'entity-1',
              to_entity_id: 'entity-2',
            },
            {
              id: 'rel-2',
              from_entity_id: 'entity-2',
              to_entity_id: 'entity-3',
            },
            {
              id: 'rel-3',
              from_entity_id: 'entity-3',
              to_entity_id: 'entity-4',
            },
          ],
        },
      };

      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      const result = await handler.handler({
        entity_id: 'entity-1',
        depth: 3,
      });

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 3, undefined);
    });

    it('should pass relation_types filter to getEntityNetwork', async () => {
      const mockResult = { success: true, data: { nodes: [], edges: [] } };
      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:relation:network');
      await handler.handler({
        entity_id: 'entity-1',
        depth: 2,
        relation_types: ['works_at', 'tagged_with'],
      });

      expect(
        mockServices.kgRelationshipService!.getEntityNetwork
      ).toHaveBeenCalledWith('entity-1', 2, {
        relationTypes: ['works_at', 'tagged_with'],
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in create relation', async () => {
      mockServices.kgRelationshipService!.createRelation = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('kg:relation:create');

      await expect(
        handler.handler({
          from_entity_id: 'entity-1',
          to_entity_id: 'entity-2',
          type: 'has_email',
        })
      ).rejects.toThrow('Database error');
    });

    it('should handle service errors in get relations', async () => {
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handler = registeredHandlers.get('kg:relation:get');

      await expect(
        handler.handler({
          from_entity_id: 'entity-1',
        })
      ).rejects.toThrow('Query failed');
    });

    it('should handle service errors in delete relation', async () => {
      mockServices.kgRelationshipService!.deleteRelation = vi
        .fn()
        .mockRejectedValue(new Error('Delete failed'));

      const handler = registeredHandlers.get('kg:relation:delete');

      await expect(handler.handler({ id: 'rel-123' })).rejects.toThrow(
        'Delete failed'
      );
    });

    it('should handle service errors in traverse', async () => {
      mockServices.kgRelationshipService!.traverseRelations = vi
        .fn()
        .mockRejectedValue(new Error('Traversal failed'));

      const handler = registeredHandlers.get('kg:relation:traverse');

      await expect(
        handler.handler({
          entity_id: 'entity-1',
          depth: 2,
        })
      ).rejects.toThrow('Traversal failed');
    });

    it('should handle service errors in network analysis', async () => {
      mockServices.kgRelationshipService!.getEntityNetwork = vi
        .fn()
        .mockRejectedValue(new Error('Network analysis failed'));

      const handler = registeredHandlers.get('kg:relation:network');

      await expect(
        handler.handler({
          entity_id: 'entity-1',
          depth: 1,
        })
      ).rejects.toThrow('Network analysis failed');
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have appropriate rate limits for create operations', () => {
      const handler = registeredHandlers.get('kg:relation:create');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should have higher rate limits for read operations', () => {
      const handler = registeredHandlers.get('kg:relation:get');
      expect(handler.rateLimit).toEqual({
        maxRequests: 500,
        windowMs: 60000,
      });
    });

    it('should have lower rate limits for delete operations', () => {
      const handler = registeredHandlers.get('kg:relation:delete');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should have moderate rate limits for traverse operations', () => {
      const handler = registeredHandlers.get('kg:relation:traverse');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should have moderate rate limits for network operations', () => {
      const handler = registeredHandlers.get('kg:relation:network');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });
  });
});
