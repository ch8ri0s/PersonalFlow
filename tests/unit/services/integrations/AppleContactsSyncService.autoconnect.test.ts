// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncService auto-reconnect on startup
 * Verifies that:
 * - Bridge auto-enables when connection flag is set (returning user)
 * - Bridge does NOT auto-enable on first launch (no connection flag)
 * - Bridge does NOT auto-enable on non-macOS platforms
 * - Auto-enable failures are non-fatal
 * - requestPermission saves the connection flag on success
 */
import {
  grantedMacContactsConsent,
  neverGrantedConsent,
} from '../../../helpers/consent-stub';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the Swift bridge
const mockSwiftBridge = {
  getStatus: vi.fn().mockResolvedValue({
    platform: 'darwin',
    supported: true,
    authorized: true,
    connected: true,
  }),
  enable: vi.fn().mockResolvedValue({
    platform: 'darwin',
    supported: true,
    authorized: true,
    connected: true,
  }),
  list: vi.fn().mockResolvedValue([]),
};

vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => mockSwiftBridge),
    },
  })
);

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';

/**
 * Create a minimal mock DB (still needed for AppleSyncStateRepository in constructor)
 */
function createMockDb() {
  const mockPrepare = vi.fn().mockReturnValue({
    get: vi.fn(),
    run: vi.fn(),
    all: vi.fn().mockReturnValue([]),
  });

  return {
    isConnected: vi.fn().mockReturnValue(true),
    db: {
      prepare: mockPrepare,
      exec: vi.fn(),
    },
    prepare: mockPrepare,
  };
}

/**
 * Create a mock SettingsService that returns the given connected state
 */
function createMockSettingsService(connected: boolean) {
  return {
    getSetting: vi.fn().mockResolvedValue({
      success: true,
      data: connected,
    }),
    setSetting: vi.fn().mockResolvedValue({
      success: true,
    }),
  };
}

function createMockServices() {
  return {
    entityService: {
      createEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      updateEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      getEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
    },
    relationshipService: {
      createRelation: vi.fn().mockImplementation((options) => {
        if (typeof options === 'string') {
          throw new Error(
            'createRelation expects CreateRelationOptions object, not positional args'
          );
        }
        return Promise.resolve({ success: true });
      }),
      relationExists: vi.fn().mockResolvedValue(false),
    },
    searchService: {
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    },
    transactionManager: {
      executeWithRetry: vi.fn().mockImplementation(async (fn: any) => fn()),
    },
  };
}

describe('AppleContactsSyncService - Auto-Reconnect on Startup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('when connection flag is set (returning user)', () => {
    it('should auto-enable the bridge on initialize', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        grantedMacContactsConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();

      // The reconnect is fire-and-forget and now consults the consent gate
      // first, so enable() lands a few microtasks after initialize().
      await vi.waitFor(() =>
        expect(mockSwiftBridge.enable).toHaveBeenCalledTimes(1)
      );
    });

    it('should NOT auto-enable the bridge when mac_contacts consent is absent on a sealed store', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      // Every key reads `true`, so the Story 62.1 seal is present too.
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await expect(service.initialize()).resolves.toBeUndefined();
      // Drain the fire-and-forget reconnect before asserting the negative.
      await service.getStatus();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });

    it('should report authorized status after auto-reconnect', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        grantedMacContactsConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      expect(status.data?.permission).toBe('authorized');
      expect(status.data?.connected).toBe(true);
    });
  });

  describe('when no connection flag exists (first-time user)', () => {
    it('should NOT auto-enable the bridge', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();
      // Drain the fire-and-forget reconnect before asserting the negative.
      await service.getStatus();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });

    it('should report notDetermined permission for first-time user', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      // Bridge not enabled → getStatus returns authorized: false
      mockSwiftBridge.getStatus.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: false,
        connected: false,
      });

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      expect(status.data?.permission).toBe('notDetermined');
      expect(status.data?.connected).toBe(false);
    });
  });

  describe('when no settingsService is injected', () => {
    it('should NOT auto-enable the bridge (graceful degradation)', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      // No setSettingsService call

      await service.initialize();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });

  describe('on non-macOS platforms', () => {
    it('should NOT attempt to enable the bridge', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(false) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        // Consented, so the platform guard alone must prevent enable().
        grantedMacContactsConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();
      // Drain the fire-and-forget reconnect before asserting the negative.
      await service.getStatus();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });

  describe('requestPermission saves connection flag', () => {
    it('should save connection flag when permission is granted', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();

      await service.requestPermission();

      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'macContacts.connected',
          value: true,
        })
      );
    });

    it('should NOT save connection flag when permission is denied', async () => {
      mockSwiftBridge.enable.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: false,
        connected: false,
      });

      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();

      const result = await service.requestPermission();

      expect(result.success).toBe(true);
      expect(result.data?.granted).toBe(false);
      expect(mockSettings.setSetting).not.toHaveBeenCalled();
    });
  });

  describe('error resilience', () => {
    it('should not fail initialization if bridge enable throws', async () => {
      mockSwiftBridge.enable.mockRejectedValueOnce(
        new Error('ContactsHelper not available')
      );

      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        grantedMacContactsConsent
      );
      service.setSettingsService(mockSettings as any);

      // Should not throw
      await expect(service.initialize()).resolves.not.toThrow();
      await vi.waitFor(() => expect(mockSwiftBridge.enable).toHaveBeenCalled());
    });

    it('should not fail initialization if getSetting throws', async () => {
      const mockSettings = {
        getSetting: vi
          .fn()
          .mockRejectedValue(new Error('SettingsService not ready')),
        setSetting: vi.fn(),
      };

      const mockDb = createMockDb();
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      // Should not throw — error is caught and logged
      await expect(service.initialize()).resolves.not.toThrow();
      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });

  describe('getStatus() gates connected on both TCC + connection flag', () => {
    it('should report disconnected when bridge authorized but flag missing (no auto-resurrect)', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      // Flag is NOT set — simulates a user who explicitly disconnected.
      // TCC permission remains granted (macOS can't revoke it from our app).
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      mockSwiftBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
        permission: 'authorized',
      });

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();
      mockSettings.setSetting.mockClear();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      // Must stay disconnected so explicit user disconnect sticks —
      // getStatus must NOT auto-resurrect the flag.
      expect(status.data?.connected).toBe(false);
      expect(mockSettings.setSetting).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'macContacts.connected' })
      );
    });

    it('disconnect() clears the connection flag and subsequent getStatus reports disconnected', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      mockSwiftBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
        permission: 'authorized',
      });

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);
      await service.initialize();

      const before = await service.getStatus();
      expect(before.data?.connected).toBe(true);

      // Flip the persisted flag to disconnected for subsequent reads.
      mockSettings.getSetting.mockResolvedValue({ success: true, data: false });

      const result = await service.disconnect();
      expect(result.success).toBe(true);
      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({ key: 'macContacts.connected', value: false })
      );

      const after = await service.getStatus();
      expect(after.data?.connected).toBe(false);
    });

    it('should report connected when bridge authorized and flag already set', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      mockSwiftBridge.getStatus.mockResolvedValue({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
        permission: 'authorized',
      });

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);

      await service.initialize();
      mockSettings.setSetting.mockClear();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      expect(status.data?.connected).toBe(true);
      // Flag already present — no write expected.
      expect(mockSettings.setSetting).not.toHaveBeenCalledWith(
        expect.objectContaining({ key: 'macContacts.connected' })
      );
    });
  });

  describe('disconnect() cleans up sync state and import settings', () => {
    it('deletes all apple_sync_state rows and resets import settings without soft-deleting contacts', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(true);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);
      await service.initialize();

      const result = await service.disconnect();

      expect(result.success).toBe(true);
      // The DELETE runs through AppleSyncStateRepository.deleteAll().
      expect(mockDb.prepare).toHaveBeenCalledWith(
        'DELETE FROM apple_sync_state'
      );
      // Disconnect must never soft-delete contact entities — that is
      // resetAllImports()'s job, not disconnect()'s.
      expect(mocks.entityService.deleteEntity).not.toHaveBeenCalled();
      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'macContacts.lastImportAt',
          value: null,
        })
      );
      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'macContacts.lastImportStats',
          value: null,
        })
      );
      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'macContacts.importDismissed',
          value: false,
        })
      );
      expect(mockSettings.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'macContacts.connected',
          value: false,
        })
      );
    });

    it('still deletes sync-state rows when no settingsService is injected (graceful degradation)', async () => {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      // No setSettingsService call — status.clearConnectionFlag() and the
      // settings-clearing step inside clearSyncStateOnDisconnect() both
      // no-op without a settingsService, but the sync-state DELETE must
      // still run.
      await service.initialize();

      const result = await service.disconnect();

      expect(result.success).toBe(true);
      expect(mockDb.prepare).toHaveBeenCalledWith(
        'DELETE FROM apple_sync_state'
      );
    });
  });

  describe('requestPermission()', () => {
    function makeService() {
      const mockDb = createMockDb();
      const mocks = createMockServices();
      const mockSettings = createMockSettingsService(false);
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };
      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker,
        neverGrantedConsent
      );
      service.setSettingsService(mockSettings as any);
      return { service, mockSettings };
    }

    it('returns success:false when bridge enable returns an error field', async () => {
      mockSwiftBridge.enable.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: false,
        connected: false,
        permission: 'notDetermined',
        error: 'Helper unavailable',
      });
      const { service } = makeService();

      const result = await service.requestPermission();

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Helper unavailable/i);
    });

    it('returns success:true with granted:true when bridge reports authorized', async () => {
      mockSwiftBridge.enable.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: true,
        connected: true,
        permission: 'authorized',
      });
      const { service } = makeService();

      const result = await service.requestPermission();

      expect(result.success).toBe(true);
      expect((result as any).data?.granted).toBe(true);
    });

    it('returns success:true with granted:false when OS denies but helper ran fine', async () => {
      mockSwiftBridge.enable.mockResolvedValueOnce({
        platform: 'darwin',
        supported: true,
        authorized: false,
        connected: false,
        permission: 'denied',
        // No error field — OS denied but helper started successfully
      });
      const { service } = makeService();

      const result = await service.requestPermission();

      expect(result.success).toBe(true);
      expect((result as any).data?.granted).toBe(false);
    });
  });
});
