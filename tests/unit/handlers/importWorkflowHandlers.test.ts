/**
 * Import Workflow IPC Handlers Unit Tests
 * Tests for bulk data import and deduplication IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerImportWorkflowHandlers } from '../../../src/electron/handlers/migrated/importWorkflowHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Import Workflow IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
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
      kgWorkflowService: {
        importData: vi.fn(),
        deduplicateAllEntities: vi.fn(),
      },
    } as any;

    registerImportWorkflowHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 2 import workflow handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(2);
    });

    it('should register kg:workflow:import handler', () => {
      expect(registeredHandlers.has('kg:workflow:import')).toBe(true);
      const handler = registeredHandlers.get('kg:workflow:import');
      expect(handler.rateLimit).toEqual({
        maxRequests: 5,
        windowMs: 60000,
      });
    });

    it('should register kg:workflow:deduplicateAll handler', () => {
      expect(registeredHandlers.has('kg:workflow:deduplicateAll')).toBe(true);
      const handler = registeredHandlers.get('kg:workflow:deduplicateAll');
      expect(handler.rateLimit).toEqual({
        maxRequests: 2,
        windowMs: 60000,
      });
    });
  });

  describe('kg:workflow:import Handler', () => {
    it('should import data with given format', async () => {
      const mockResult = {
        success: true,
        data: { imported: 10, duplicates: 2 },
      };
      mockServices.kgWorkflowService!.importData = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:workflow:import');
      const result = await handler.handler({
        data: [{ first_name: 'John', last_name: 'Doe' }],
        format: 'csv',
      });

      expect(result).toEqual(mockResult);
      expect(mockServices.kgWorkflowService!.importData).toHaveBeenCalledWith(
        [{ first_name: 'John', last_name: 'Doe' }],
        'csv'
      );
    });

    it('should throw when workflow service is not available', async () => {
      const servicesWithout = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerImportWorkflowHandlers(localFactory, servicesWithout);

      const handler = localHandlers.get('kg:workflow:import');
      const result = await handler.handler({ data: [], format: 'csv' });
      expect(result).toMatchObject({
        success: false,
        error: 'Workflow service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:workflow:deduplicateAll Handler', () => {
    it('should trigger global deduplication', async () => {
      const mockResult = {
        success: true,
        data: { groups: 5, mergedCount: 3 },
      };
      mockServices.kgWorkflowService!.deduplicateAllEntities = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('kg:workflow:deduplicateAll');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        mockServices.kgWorkflowService!.deduplicateAllEntities
      ).toHaveBeenCalled();
    });

    it('should throw when workflow service is not available', async () => {
      const servicesWithout = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerImportWorkflowHandlers(localFactory, servicesWithout);

      const handler = localHandlers.get('kg:workflow:deduplicateAll');
      const result = await handler.handler({});
      expect(result).toMatchObject({
        success: false,
        error: 'Workflow service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have very strict limits for expensive import operations', () => {
      const importHandler = registeredHandlers.get('kg:workflow:import');
      expect(importHandler.rateLimit.maxRequests).toBe(5);
    });

    it('should have the strictest limits for deduplication', () => {
      const dedupHandler = registeredHandlers.get('kg:workflow:deduplicateAll');
      expect(dedupHandler.rateLimit.maxRequests).toBe(2);
    });
  });
});
