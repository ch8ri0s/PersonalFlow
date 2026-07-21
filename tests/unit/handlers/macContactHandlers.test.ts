/**
 * macOS Contacts IPC Handlers Unit Tests
 * Tests for macOS Contacts integration IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMacContactHandlers } from '../../../src/plugins/apple-contacts/handlers/macContactHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('macOS Contacts IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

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
        getSyncHealth: vi.fn(),
        getOpenSyncConflicts: vi.fn(),
      },
      conflictDetectionService: {
        resolveConflict: vi.fn(),
        resolveAllConflicts: vi.fn(),
      },
      kgSettingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue({ success: true }),
      },
      autoSyncScheduler: {
        onSettingChanged: vi.fn().mockResolvedValue(undefined),
        setPollIntervalMs: vi.fn().mockResolvedValue(undefined),
      },
    } as any;

    registerMacContactHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'macContacts:getStatus',
        'macContacts:getPermissionStatus',
        'macContacts:viewContacts',
        'macContacts:disconnect',
        'macContacts:requestPermission',
        'macContacts:import',
        'macContacts:sync',
        'macContacts:syncContactToApple',
        'macContacts:getSyncStates',
        'macContacts:resetAllImports',
        'macContacts:deleteSyncState',
        'macContacts:setAutoSync',
        'macContacts:setSyncInterval',
        'macContacts:getSyncHealth',
        'macContacts:getWriteBackStatus',
        'macContacts:processWriteBackQueue',
        'macContacts:getConflicts',
        'macContacts:resolveConflict',
        'macContacts:resolveAllConflicts',
        'macContacts:retryFailedWriteBacks',
      ]);
    });
  });

  describe('macContacts:setSyncInterval Handler', () => {
    it('persists the setting and notifies the running scheduler', async () => {
      const handler = registeredHandlers.get('macContacts:setSyncInterval');
      const result = await handler.handler({ minutes: 15 });

      expect(mockServices.kgSettingsService!.setSetting).toHaveBeenCalledWith({
        key: 'macContacts.syncIntervalMinutes',
        value: 15,
      });
      expect(
        (mockServices as any).autoSyncScheduler.setPollIntervalMs
      ).toHaveBeenCalledWith(15 * 60_000);
      expect(result).toEqual({ success: true, data: { minutes: 15 } });
    });

    it('returns failure and never touches the scheduler when persisting fails', async () => {
      (mockServices.kgSettingsService as any).setSetting = vi
        .fn()
        .mockResolvedValue({ success: false, error: 'db locked' });

      const handler = registeredHandlers.get('macContacts:setSyncInterval');
      const result = await handler.handler({ minutes: 10 });

      expect(result).toEqual({ success: false, error: 'db locked' });
      expect(
        (mockServices as any).autoSyncScheduler.setPollIntervalMs
      ).not.toHaveBeenCalled();
    });

    it('returns error when kgSettingsService is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:setSyncInterval');
      const result = await handler.handler({ minutes: 15 });

      expect(result.success).toBe(false);
      expect(result.error).toBe('SettingsService not initialized');
    });
  });

  describe('macContacts:getStatus Handler', () => {
    it('should return status from appleSyncService', async () => {
      const mockResult = {
        success: true,
        data: { connected: true, lastSync: '2026-01-01' },
      };
      (mockServices.appleSyncService as any).getStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getStatus');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
    });

    it('should return error when service is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });

    it('should handle service errors gracefully', async () => {
      (mockServices.appleSyncService as any).getStatus = vi
        .fn()
        .mockRejectedValue(new Error('Bridge failure'));

      const handler = registeredHandlers.get('macContacts:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Bridge failure');
    });
  });

  describe('macContacts:getPermissionStatus Handler', () => {
    it('should return permission status', async () => {
      const mockResult = {
        success: true,
        data: { status: 'authorized' },
      };
      (mockServices.appleSyncService as any).getPermissionStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getPermissionStatus');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
    });

    it('should return error when service is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:getPermissionStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });
  });

  describe('macContacts:viewContacts Handler (Dev only)', () => {
    it('should return error in non-development mode', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const handler = registeredHandlers.get('macContacts:viewContacts');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Debug feature only available in development');

      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('macContacts:requestPermission Handler', () => {
    it('should request permission successfully', async () => {
      const mockResult = {
        success: true,
        data: { status: 'authorized' },
      };
      (mockServices.appleSyncService as any).requestPermission = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:requestPermission');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
    });

    it('should handle permission errors', async () => {
      (mockServices.appleSyncService as any).requestPermission = vi
        .fn()
        .mockRejectedValue(new Error('Permission denied'));

      const handler = registeredHandlers.get('macContacts:requestPermission');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Permission denied');
    });
  });

  describe('macContacts:import Handler', () => {
    it('should import contacts', async () => {
      const mockResult = {
        success: true,
        data: { imported: 50 },
      };
      (mockServices.appleSyncService as any).importContacts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:import');
      const result = await handler.handler({ groups: ['All Contacts'] });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).importContacts
      ).toHaveBeenCalledWith({ groups: ['All Contacts'] });
    });

    it('should handle import errors', async () => {
      (mockServices.appleSyncService as any).importContacts = vi
        .fn()
        .mockRejectedValue(new Error('Import failed'));

      const handler = registeredHandlers.get('macContacts:import');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Import failed');
    });
  });

  describe('macContacts:sync Handler', () => {
    it('should sync contacts', async () => {
      const mockResult = {
        success: true,
        data: { synced: 10, updated: 3 },
      };
      (mockServices.appleSyncService as any).syncContacts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:sync');
      const result = await handler.handler({ direction: 'both' });

      expect(result).toEqual(mockResult);
    });
  });

  describe('macContacts:syncContactToApple Handler', () => {
    it('should return error when write-back is not enabled', async () => {
      (mockServices as any).kgSettingsService.getSetting = vi
        .fn()
        .mockResolvedValue({ success: true, data: false });

      const handler = registeredHandlers.get('macContacts:syncContactToApple');
      const result = await handler.handler({ contactId: 'contact-123' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Write-back is not enabled');
    });

    it('should sync a single contact to Apple', async () => {
      const mockResult = { success: true };
      (mockServices.appleSyncService as any).syncContactToApple = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:syncContactToApple');
      const result = await handler.handler({ contactId: 'contact-123' });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).syncContactToApple
      ).toHaveBeenCalledWith('contact-123');
    });
  });

  describe('macContacts:getSyncStates Handler', () => {
    it('should get sync states', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'ss-1', status: 'synced' }],
      };
      (mockServices.appleSyncService as any).getSyncStates = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getSyncStates');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
    });
  });

  describe('macContacts:deleteSyncState Handler', () => {
    it('should delete sync state', async () => {
      const mockResult = { success: true };
      (mockServices.appleSyncService as any).deleteSyncState = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:deleteSyncState');
      const result = await handler.handler({ syncStateId: 'ss-1' });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).deleteSyncState
      ).toHaveBeenCalledWith('ss-1');
    });
  });

  describe('macContacts:getWriteBackStatus Handler', () => {
    it('should return write-back queue stats', async () => {
      const mockResult = {
        success: true,
        data: { pending: 3, failed: 1, enabled: true },
      };
      (mockServices.appleSyncService as any).getWriteBackQueueStats = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getWriteBackStatus');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
    });

    it('should return error when service is not initialized', async () => {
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
        .mockRejectedValue(new Error('Queue stats failed'));

      const handler = registeredHandlers.get('macContacts:getWriteBackStatus');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Queue stats failed');
    });
  });

  describe('macContacts:processWriteBackQueue Handler', () => {
    it('should process write-back queue', async () => {
      const mockResult = {
        success: true,
        data: { processed: 5, failed: 0 },
      };
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get(
        'macContacts:processWriteBackQueue'
      );
      const result = await handler.handler({ batch_size: 10 });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).processWriteBackQueue
      ).toHaveBeenCalledWith({ batch_size: 10 });
    });

    it('should return error when service is not initialized', async () => {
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
  });

  describe('macContacts:getConflicts Handler', () => {
    it('should return open sync_conflicts from the engine (Story 53.6 Patch G)', async () => {
      const mockResult = {
        success: true,
        data: [{ id: 'conflict-1', source: 'apple', status: 'open' }],
      };
      (mockServices.appleSyncService as any).getOpenSyncConflicts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:getConflicts');
      const result = await handler.handler();

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).getOpenSyncConflicts
      ).toHaveBeenCalledWith();
    });

    it('should return error when service is not initialized', async () => {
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
  });

  describe('macContacts:resolveConflict Handler', () => {
    it('should resolve a single conflict', async () => {
      const mockResult = { success: true };
      (mockServices as any).conflictDetectionService.resolveConflict = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:resolveConflict');
      const params = {
        syncStateId: 'ss-1',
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
        syncStateId: 'ss-1',
        resolutionStrategy: 'prefer_local',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('ConflictDetectionService not initialized');
    });
  });

  describe('macContacts:resolveAllConflicts Handler', () => {
    it('should resolve all conflicts for a sync state', async () => {
      const mockResult = { success: true, data: { resolved: 3 } };
      (mockServices as any).conflictDetectionService.resolveAllConflicts = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:resolveAllConflicts');
      const params = { syncStateId: 'ss-1', strategy: 'prefer_apple' };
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
        syncStateId: 'ss-1',
        strategy: 'prefer_local',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('ConflictDetectionService not initialized');
    });
  });

  describe('macContacts:retryFailedWriteBacks Handler', () => {
    it('should retry failed write-backs via processWriteBackQueue', async () => {
      const mockResult = {
        success: true,
        data: { processed: 2, failed: 0 },
      };
      (mockServices.appleSyncService as any).processWriteBackQueue = vi
        .fn()
        .mockResolvedValue(mockResult);
      (mockServices as any).writeBackQueueService = {
        retryFailed: vi.fn().mockResolvedValue(undefined),
      };

      const handler = registeredHandlers.get(
        'macContacts:retryFailedWriteBacks'
      );
      const result = await handler.handler({ maxRetries: 3 });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices as any).writeBackQueueService.retryFailed
      ).toHaveBeenCalledWith(3);
      expect(
        (mockServices.appleSyncService as any).processWriteBackQueue
      ).toHaveBeenCalledWith();
    });

    it('should return error when service is not initialized', async () => {
      const noServiceServices = {} as Services;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerMacContactHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('macContacts:retryFailedWriteBacks');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
    });
  });
});
