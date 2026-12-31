/**
 * macOS Contacts IPC Handlers Unit Tests
 * Tests for macOS Contacts integration IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerMacContactHandlers } from '../../../src/plugins/apple-contacts/handlers/macContactHandlers';
import { consentRefusal } from '../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';
import { logger } from '../../../src/utils/logger';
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
        getSyncStates: vi.fn(),
        deleteSyncState: vi.fn(),
        getMacContactsBridge: vi.fn(),
        getWriteBackQueueStats: vi.fn(),
        processWriteBackQueue: vi.fn(),
        getSyncHealth: vi.fn(),
        retryQuarantined: vi.fn(),
        // Story 62.4 gate consulted by requestPermission / viewContacts.
        checkMacContactsConsent: vi.fn().mockResolvedValue('allow'),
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
        'macContacts:openPrivacySettings',
        'macContacts:import',
        'macContacts:sync',
        'macContacts:getSyncStates',
        'macContacts:resetAllImports',
        'macContacts:deleteSyncState',
        'macContacts:setAutoSync',
        'macContacts:setSyncInterval',
        'macContacts:getSyncHealth',
        'macContacts:retryQuarantined',
        'macContacts:getWriteBackStatus',
        'macContacts:processWriteBackQueue',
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
    async function runInNodeEnv(nodeEnv: string): Promise<any> {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = nodeEnv;
      try {
        return await registeredHandlers
          .get('macContacts:viewContacts')!
          .handler();
      } finally {
        process.env.NODE_ENV = originalEnv;
      }
    }

    it('should return error in non-development mode without reading consent', async () => {
      const result = await runInNodeEnv('production');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Debug feature only available in development');
      expect(
        (mockServices.appleSyncService as any).checkMacContactsConsent
      ).not.toHaveBeenCalled();
    });

    it('lists the address book in development when consent allows', async () => {
      const contacts = [{ identifier: 'a' }, { identifier: 'b' }];
      const bridge = { list: vi.fn().mockResolvedValue(contacts) };
      (mockServices.appleSyncService as any).getMacContactsBridge = vi
        .fn()
        .mockReturnValue(bridge);

      const result = await runInNodeEnv('development');

      expect(result).toEqual({ success: true, data: { contacts, count: 2 } });
      expect(bridge.list).toHaveBeenCalledTimes(1);
    });

    // DW-208 sibling surface: bridge.list() reads the real address book.
    it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'] as const)(
      'refuses with %s before reaching the bridge in development',
      async (decision) => {
        const service = mockServices.appleSyncService as any;
        service.checkMacContactsConsent.mockResolvedValue(decision);
        const info = vi.spyOn(logger, 'info');

        const result = await runInNodeEnv('development');

        expect(result).toEqual(consentRefusal(decision));
        expect(result.code).toBe(decision);
        expect(service.getMacContactsBridge).not.toHaveBeenCalled();
        expect(info).toHaveBeenCalledWith(
          'macContacts:viewContacts refused: mac_contacts consent refused',
          { code: decision }
        );
      }
    );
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

    // DW-209: requestPermission runs bridge.enable(), which touches the real
    // address book — the mac_contacts gate refuses before the service call.
    it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'] as const)(
      'refuses with %s without calling requestPermission',
      async (decision) => {
        const service = mockServices.appleSyncService as any;
        service.checkMacContactsConsent.mockResolvedValue(decision);
        const info = vi.spyOn(logger, 'info');

        const handler = registeredHandlers.get('macContacts:requestPermission');
        const result = await handler.handler();

        expect(result).toEqual(consentRefusal(decision));
        expect(result.code).toBe(decision);
        expect(service.requestPermission).not.toHaveBeenCalled();
        expect(info).toHaveBeenCalledWith(
          'macContacts:requestPermission refused: mac_contacts consent refused',
          { code: decision }
        );
      }
    );

    it('reads consent at call time, on every call', async () => {
      const service = mockServices.appleSyncService as any;
      service.requestPermission.mockResolvedValue({
        success: true,
        data: { granted: true },
      });
      service.checkMacContactsConsent
        .mockResolvedValueOnce('allow')
        .mockResolvedValueOnce('CONSENT_REQUIRED');
      const handler = registeredHandlers.get('macContacts:requestPermission');

      expect((await handler.handler()).success).toBe(true);
      expect((await handler.handler()).code).toBe('CONSENT_REQUIRED');
      expect(service.checkMacContactsConsent).toHaveBeenCalledTimes(2);
      expect(service.requestPermission).toHaveBeenCalledTimes(1);
    });

    // DW-262: a grant made mid-session tells the plugin, which starts the
    // auto-sync poll and the live watch without waiting for a restart.
    describe('onPermissionGranted hook (DW-262)', () => {
      function registerWithHook(): {
        handlers: Map<string, any>;
        onPermissionGranted: ReturnType<typeof vi.fn>;
      } {
        const local = makeMockFactory();
        const onPermissionGranted = vi.fn().mockResolvedValue(undefined);
        registerMacContactHandlers(local.factory, mockServices as any, {
          onPermissionGranted,
        });
        return { handlers: local.registeredHandlers, onPermissionGranted };
      }

      it('fires once the permission is granted, and returns the result unchanged', async () => {
        const granted = { success: true, data: { granted: true } };
        (mockServices.appleSyncService as any).requestPermission = vi
          .fn()
          .mockResolvedValue(granted);
        const { handlers, onPermissionGranted } = registerWithHook();

        const result = await handlers
          .get('macContacts:requestPermission')
          .handler();

        expect(result).toEqual(granted);
        expect(onPermissionGranted).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['denied', { success: true, data: { granted: false } }],
        ['failed', { success: false, error: 'helper missing' }],
      ])('does not fire when the request was %s', async (_label, outcome) => {
        (mockServices.appleSyncService as any).requestPermission = vi
          .fn()
          .mockResolvedValue(outcome);
        const { handlers, onPermissionGranted } = registerWithHook();

        await handlers.get('macContacts:requestPermission').handler();

        expect(onPermissionGranted).not.toHaveBeenCalled();
      });

      it('does not fire when consent refuses the request', async () => {
        const service = mockServices.appleSyncService as any;
        service.checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
        service.requestPermission = vi
          .fn()
          .mockResolvedValue({ success: true, data: { granted: true } });
        const { handlers, onPermissionGranted } = registerWithHook();

        await handlers.get('macContacts:requestPermission').handler();

        expect(onPermissionGranted).not.toHaveBeenCalled();
      });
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

  describe('macContacts:retryQuarantined Handler', () => {
    it('should retry a specific quarantined ident', async () => {
      const mockResult = { success: true, data: { cleared: 1 } };
      (mockServices.appleSyncService as any).retryQuarantined = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:retryQuarantined');
      const result = await handler.handler({ ident: 'apple-1' });

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).retryQuarantined
      ).toHaveBeenCalledWith('apple-1');
    });

    it('should retry all quarantined idents when none is given', async () => {
      const mockResult = { success: true, data: { cleared: 3 } };
      (mockServices.appleSyncService as any).retryQuarantined = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handler = registeredHandlers.get('macContacts:retryQuarantined');
      const result = await handler.handler({});

      expect(result).toEqual(mockResult);
      expect(
        (mockServices.appleSyncService as any).retryQuarantined
      ).toHaveBeenCalledWith(undefined);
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

      const handler = localHandlers.get('macContacts:retryQuarantined');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('AppleContactsSyncService not initialized');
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
