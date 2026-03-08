/**
 * macOS Contacts Write-Back & Conflict Resolution IPC Handlers Unit Tests
 * Tests for registerWriteBackHandlers() channels in macContactHandlers.ts
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMacContactHandlers } from '../../../src/electron/handlers/migrated/macContactHandlers';
import type { Services } from '../../../src/types/serviceManager';

describe('macOS Contacts Write-Back & Conflict Resolution Handlers', () => {
  let factory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    mockServices = {
      appleSyncService: {
        getStatus: vi.fn(),
        getPermissionStatus: vi.fn(),
        requestPermission: vi.fn(),
        importContacts: vi.fn(),
        syncContacts: vi.fn(),
        syncContactToApple: vi.fn(),
        getSyncStates: vi.fn(),
        deleteSyncState: vi.fn(),
        getMacContactsBridge: vi.fn(),
        getWriteBackQueueStats: vi.fn(),
        processWriteBackQueue: vi.fn(),
      },
      conflictDetectionService: {
        resolveConflict: vi.fn(),
        resolveAllConflicts: vi.fn(),
      },
      kgSettingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
      },
    } as any;

    registerMacContactHandlers(factory, mockServices);
  });

  describe('macContacts:getWriteBackStatus', () => {
    it('should return write-back queue stats from appleSyncService', async () => {
      const mockResult = {
        success: true,
        data: { pending: 5, failed: 2, completed: 10, enabled: true },
      };
      (mockServices.appleSyncService as any).getWriteBackQueueStats = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getWriteBackStatus');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
    });

    it('should return error when appleSyncService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:getWriteBackStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices.appleSyncService as any).getWriteBackQueueStats = vi
        .fn()
        .mockRejectedValue(new Error('Database connection lost'));

      const handler = registeredHandlers.get('macContacts:getWriteBackStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection lost');
    });
  });

  describe('macContacts:processWriteBackQueue', () => {
    it('should process write-back queue with params', async () => {
      const mockResult = {
        success: true,
        data: { processed: 8, failed: 1 },
      };
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'macContacts:processWriteBackQueue'
      );
      const params = { batch_size: 20 };
      const result = await handler.handler(params);

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).processWriteBackQueue
      ).toHaveBeenCalledWith(params);
    });

    it('should return error when write-back is not enabled', async () => {
      (mockServices as any).kgSettingsService.getSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: false });

      const handler = registeredHandlers.get(
        'macContacts:processWriteBackQueue'
      );
      const result = await handler.handler({ batch_size: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Write-back is not enabled');
    });

    it('should return error when appleSyncService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:processWriteBackQueue');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockRejectedValue(new Error('Write-back processing failed'));

      const handler = registeredHandlers.get(
        'macContacts:processWriteBackQueue'
      );
      const result = await handler.handler({ batch_size: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Write-back processing failed');
    });
  });

  describe('macContacts:getConflicts', () => {
    it('should return conflicts by calling getSyncStates with status conflict', async () => {
      const mockResult = {
        success: true,
        data: [
          {
            id: 'a0000000-0000-4000-a000-000000000001',
            status: 'conflict',
            entity_id: 'a0000000-0000-4000-a000-000000000002',
          },
          {
            id: 'a0000000-0000-4000-a000-000000000003',
            status: 'conflict',
            entity_id: 'a0000000-0000-4000-a000-000000000004',
          },
        ],
      };
      (mockServices.appleSyncService as any).getSyncStates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getConflicts');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).getSyncStates
      ).toHaveBeenCalledWith({ status: 'conflict' });
    });

    it('should return error when appleSyncService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:getConflicts');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices.appleSyncService as any).getSyncStates = vi
        .fn()
        .mockRejectedValue(new Error('Failed to query sync states'));

      const handler = registeredHandlers.get('macContacts:getConflicts');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to query sync states');
    });
  });

  describe('macContacts:resolveConflict', () => {
    it('should resolve a single conflict via conflictDetectionService', async () => {
      const mockResult = {
        success: true,
        data: { resolved: true },
      };
      (mockServices as any).conflictDetectionService.resolveConflict = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:resolveConflict');
      const params = {
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        resolutionStrategy: 'prefer_local',
        fieldName: undefined,
        manualValue: undefined,
      };
      const result = await handler.handler(params);

      expect(result).toEqual(mockResult);
      expect(
        (mockServices as any).conflictDetectionService.resolveConflict
      ).toHaveBeenCalledWith(params.syncStateId, {
        resolution_strategy: params.resolutionStrategy,
        field_name: params.fieldName,
        manual_value: params.manualValue,
      });
    });

    it('should return error when conflictDetectionService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:resolveConflict');
      const result = await handler.handler({
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        resolutionStrategy: 'prefer_local',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('ConflictDetectionService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices as any).conflictDetectionService.resolveConflict = vi
        .fn()
        .mockRejectedValue(new Error('Conflict resolution failed'));

      const handler = registeredHandlers.get('macContacts:resolveConflict');
      const result = await handler.handler({
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        resolutionStrategy: 'prefer_apple',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Conflict resolution failed');
    });
  });

  describe('macContacts:resolveAllConflicts', () => {
    it('should resolve all conflicts via conflictDetectionService', async () => {
      const mockResult = {
        success: true,
        data: { resolved: 5 },
      };
      (mockServices as any).conflictDetectionService.resolveAllConflicts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:resolveAllConflicts');
      const params = {
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        strategy: 'prefer_apple' as const,
      };
      const result = await handler.handler(params);

      expect(result).toEqual(mockResult);
      expect(
        (mockServices as any).conflictDetectionService.resolveAllConflicts
      ).toHaveBeenCalledWith(params.syncStateId, params.strategy);
    });

    it('should return error when conflictDetectionService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:resolveAllConflicts');
      const result = await handler.handler({
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        strategy: 'prefer_local',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('ConflictDetectionService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices as any).conflictDetectionService.resolveAllConflicts = vi
        .fn()
        .mockRejectedValue(new Error('Batch conflict resolution failed'));

      const handler = registeredHandlers.get('macContacts:resolveAllConflicts');
      const result = await handler.handler({
        syncStateId: 'a0000000-0000-4000-a000-000000000001',
        strategy: 'prefer_local',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Batch conflict resolution failed');
    });
  });

  describe('macContacts:retryFailedWriteBacks', () => {
    it('should return error when write-back is not enabled', async () => {
      (mockServices as any).kgSettingsService.getSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: false });

      const handler = registeredHandlers.get(
        'macContacts:retryFailedWriteBacks'
      );
      const result = await handler.handler({ maxRetries: 5 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Write-back is not enabled');
    });

    it('should retry failed write-backs by calling processWriteBackQueue with batch_size from maxRetries', async () => {
      const mockResult = {
        success: true,
        data: { processed: 3, failed: 0 },
      };
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'macContacts:retryFailedWriteBacks'
      );
      const result = await handler.handler({ maxRetries: 5 });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).processWriteBackQueue
      ).toHaveBeenCalledWith({ batch_size: 5 });
    });

    it('should return error when appleSyncService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:retryFailedWriteBacks');
      const result = await handler.handler({ maxRetries: 3 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockRejectedValue(new Error('Retry processing failed'));

      const handler = registeredHandlers.get(
        'macContacts:retryFailedWriteBacks'
      );
      const result = await handler.handler({ maxRetries: 10 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Retry processing failed');
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have read-level limits (60) for getWriteBackStatus', () => {
      expect(
        registeredHandlers.get('macContacts:getWriteBackStatus').rateLimit
          .maxRequests
      ).toBe(60);
    });

    it('should have strict limits (5) for processWriteBackQueue', () => {
      expect(
        registeredHandlers.get('macContacts:processWriteBackQueue').rateLimit
          .maxRequests
      ).toBe(5);
    });

    it('should have read-level limits (60) for getConflicts', () => {
      expect(
        registeredHandlers.get('macContacts:getConflicts').rateLimit.maxRequests
      ).toBe(60);
    });

    it('should have moderate limits (30) for resolveConflict', () => {
      expect(
        registeredHandlers.get('macContacts:resolveConflict').rateLimit
          .maxRequests
      ).toBe(30);
    });

    it('should have batch limits (10) for resolveAllConflicts', () => {
      expect(
        registeredHandlers.get('macContacts:resolveAllConflicts').rateLimit
          .maxRequests
      ).toBe(10);
    });

    it('should have strict limits (5) for retryFailedWriteBacks', () => {
      expect(
        registeredHandlers.get('macContacts:retryFailedWriteBacks').rateLimit
          .maxRequests
      ).toBe(5);
    });

    it('should use 60-second windows for all write-back handlers', () => {
      const writeBackChannels = [
        'macContacts:getWriteBackStatus',
        'macContacts:processWriteBackQueue',
        'macContacts:getConflicts',
        'macContacts:resolveConflict',
        'macContacts:resolveAllConflicts',
        'macContacts:retryFailedWriteBacks',
      ];

      for (const channel of writeBackChannels) {
        expect(registeredHandlers.get(channel).rateLimit.windowMs).toBe(60000);
      }
    });
  });
});
