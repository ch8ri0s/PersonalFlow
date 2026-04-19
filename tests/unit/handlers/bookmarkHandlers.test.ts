/**
 * Bookmark IPC Handlers Unit Tests
 * Tests for path bookmarking IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerBookmarkHandlers,
  resetBookmarkService,
} from '../../../src/electron/handlers/migrated/bookmarkHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock PathBookmarkService
const mockPathBookmarkInstance = {
  savePath: vi.fn().mockResolvedValue({ success: true }),
  getSavedPaths: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getSavedPath: vi.fn().mockResolvedValue({ success: true, data: null }),
  deleteSavedPath: vi.fn().mockResolvedValue({ success: true }),
  validatePath: vi
    .fn()
    .mockResolvedValue({ success: true, data: { valid: true } }),
  updateSavedPath: vi.fn().mockResolvedValue({ success: true }),
};

vi.mock('../../../src/services/kg/PathBookmarkService', () => {
  return {
    PathBookmarkService: function () {
      return mockPathBookmarkInstance;
    },
  };
});

describe('Bookmark IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    resetBookmarkService();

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

    mockServices = {
      kgEntityService: {
        createEntity: vi.fn(),
        getEntity: vi.fn(),
        queryEntities: vi.fn(),
      },
      kgRelationshipService: {
        createRelation: vi.fn(),
        getEntityRelations: vi.fn(),
      },
    } as any;

    registerBookmarkHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 6 bookmark handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(6);
    });

    it('should register bookmark:savePath handler', () => {
      expect(registeredHandlers.has('bookmark:savePath')).toBe(true);
      const handler = registeredHandlers.get('bookmark:savePath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register bookmark:getPaths handler', () => {
      expect(registeredHandlers.has('bookmark:getPaths')).toBe(true);
      const handler = registeredHandlers.get('bookmark:getPaths');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register bookmark:getPath handler', () => {
      expect(registeredHandlers.has('bookmark:getPath')).toBe(true);
      const handler = registeredHandlers.get('bookmark:getPath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register bookmark:deletePath handler', () => {
      expect(registeredHandlers.has('bookmark:deletePath')).toBe(true);
      const handler = registeredHandlers.get('bookmark:deletePath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 50,
        windowMs: 60000,
      });
    });

    it('should register bookmark:validatePath handler', () => {
      expect(registeredHandlers.has('bookmark:validatePath')).toBe(true);
      const handler = registeredHandlers.get('bookmark:validatePath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register bookmark:updatePath handler', () => {
      expect(registeredHandlers.has('bookmark:updatePath')).toBe(true);
      const handler = registeredHandlers.get('bookmark:updatePath');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });
  });

  describe('bookmark:savePath Handler', () => {
    it('should save a relationship path', async () => {
      const handler = registeredHandlers.get('bookmark:savePath');
      const result = await handler.handler({
        path: ['entity-1', 'entity-2', 'entity-3'],
        name: 'Test Path',
        notes: 'Some notes',
      });

      // The handler delegates to PathBookmarkService.savePath
      expect(result).toBeDefined();
    });
  });

  describe('bookmark:getPaths Handler', () => {
    it('should get all saved paths', async () => {
      const handler = registeredHandlers.get('bookmark:getPaths');
      const result = await handler.handler();
      expect(result).toBeDefined();
    });
  });

  describe('bookmark:getPath Handler', () => {
    it('should get a specific path by id', async () => {
      const handler = registeredHandlers.get('bookmark:getPath');
      const result = await handler.handler({ pathId: 'path-123' });
      expect(result).toBeDefined();
    });
  });

  describe('bookmark:deletePath Handler', () => {
    it('should delete a saved path', async () => {
      const handler = registeredHandlers.get('bookmark:deletePath');
      const result = await handler.handler({ pathId: 'path-123' });
      expect(result).toBeDefined();
    });
  });

  describe('bookmark:validatePath Handler', () => {
    it('should validate a saved path', async () => {
      const handler = registeredHandlers.get('bookmark:validatePath');
      const result = await handler.handler({ pathId: 'path-123' });
      expect(result).toBeDefined();
    });
  });

  describe('bookmark:updatePath Handler', () => {
    it('should update a saved path', async () => {
      const handler = registeredHandlers.get('bookmark:updatePath');
      const result = await handler.handler({
        pathId: 'path-123',
        name: 'Updated Name',
        notes: 'Updated notes',
      });
      expect(result).toBeDefined();
    });
  });

  describe('Service Initialization', () => {
    it('should return SERVICE_UNAVAILABLE when required services are missing', async () => {
      resetBookmarkService();

      const emptyServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
        handle: vi.fn(),
        unregister: vi.fn(),
        unregisterAll: vi.fn(),
        getMetrics: vi.fn(),
        resetMetrics: vi.fn(),
      } as any;

      registerBookmarkHandlers(localFactory, emptyServices);

      const handler = localHandlers.get('bookmark:savePath');
      const result = await handler.handler({
        path: ['a', 'b'],
        name: 'Test',
      });
      expect(result).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have higher limits for read operations', () => {
      const getPaths = registeredHandlers.get('bookmark:getPaths');
      const getPath = registeredHandlers.get('bookmark:getPath');
      expect(getPaths.rateLimit.maxRequests).toBe(200);
      expect(getPath.rateLimit.maxRequests).toBe(200);
    });

    it('should have lower limits for delete operations', () => {
      const deletePath = registeredHandlers.get('bookmark:deletePath');
      expect(deletePath.rateLimit.maxRequests).toBe(50);
    });

    it('should have moderate limits for write operations', () => {
      const savePath = registeredHandlers.get('bookmark:savePath');
      const updatePath = registeredHandlers.get('bookmark:updatePath');
      const validatePath = registeredHandlers.get('bookmark:validatePath');
      expect(savePath.rateLimit.maxRequests).toBe(100);
      expect(updatePath.rateLimit.maxRequests).toBe(100);
      expect(validatePath.rateLimit.maxRequests).toBe(100);
    });
  });
});
