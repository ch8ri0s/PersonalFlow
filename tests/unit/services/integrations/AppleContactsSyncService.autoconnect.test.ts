// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsSyncService auto-reconnect on startup
 * Verifies that:
 * - Bridge auto-enables when previous sync states exist (returning user)
 * - Bridge does NOT auto-enable on first launch (no sync states)
 * - Bridge does NOT auto-enable on non-macOS platforms
 * - Auto-enable failures are non-fatal
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the deprecated bridge
vi.mock('../../../../src/electron/native/MacContactsBridge', () => ({
  getMacContactsBridge: vi.fn(() => ({
    getPermissionStatus: vi
      .fn()
      .mockResolvedValue({ status: 'authorized', canRequest: false }),
    requestPermission: vi.fn().mockResolvedValue(true),
    getAllContacts: vi.fn().mockResolvedValue([]),
  })),
}));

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

vi.mock('../../../../src/electron/services/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: vi.fn(() => mockSwiftBridge),
  },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { AppleContactsSyncService } from '../../../../src/services/kg/integrations/AppleContactsSyncService';

function createMockDb(syncStates: unknown[] = []) {
  return {
    isConnected: vi.fn().mockReturnValue(true),
    prepare: vi.fn().mockReturnValue({
      all: vi.fn().mockReturnValue(syncStates),
      run: vi.fn(),
      get: vi.fn(),
    }),
  };
}

function createMockServices() {
  return {
    entityService: {
      createEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      updateEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      getEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
    },
    relationshipService: {
      createRelation: vi.fn().mockResolvedValue({ success: true }),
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

  describe('when previous sync states exist (returning user)', () => {
    it('should auto-enable the bridge on initialize', async () => {
      const existingSyncStates = [
        {
          id: 'sync-1',
          contact_id: 'contact-1',
          apple_identifier: 'apple-1',
          last_synced: '2026-03-01T00:00:00Z',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: '{}',
        },
      ];

      const mockDb = createMockDb(existingSyncStates);
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      await service.initialize();

      expect(mockSwiftBridge.enable).toHaveBeenCalledTimes(1);
    });

    it('should report authorized status after auto-reconnect', async () => {
      const existingSyncStates = [
        {
          id: 'sync-1',
          contact_id: 'contact-1',
          apple_identifier: 'apple-1',
          last_synced: '2026-03-01T00:00:00Z',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: '{}',
        },
      ];

      const mockDb = createMockDb(existingSyncStates);
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      await service.initialize();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      expect(status.data?.permission).toBe('authorized');
      expect(status.data?.connected).toBe(true);
    });
  });

  describe('when no previous sync states exist (first-time user)', () => {
    it('should NOT auto-enable the bridge', async () => {
      const mockDb = createMockDb([]); // No sync states
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      await service.initialize();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });

    it('should report notDetermined permission for first-time user', async () => {
      const mockDb = createMockDb([]);
      const mocks = createMockServices();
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
        platformChecker
      );

      await service.initialize();

      const status = await service.getStatus();

      expect(status.success).toBe(true);
      expect(status.data?.permission).toBe('notDetermined');
      expect(status.data?.connected).toBe(false);
    });
  });

  describe('on non-macOS platforms', () => {
    it('should NOT attempt to enable the bridge', async () => {
      const existingSyncStates = [
        {
          id: 'sync-1',
          contact_id: 'contact-1',
          apple_identifier: 'apple-1',
          last_synced: '2026-03-01T00:00:00Z',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: '{}',
        },
      ];

      const mockDb = createMockDb(existingSyncStates);
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(false) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      await service.initialize();

      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });

  describe('error resilience', () => {
    it('should not fail initialization if bridge enable throws', async () => {
      const existingSyncStates = [
        {
          id: 'sync-1',
          contact_id: 'contact-1',
          apple_identifier: 'apple-1',
          last_synced: '2026-03-01T00:00:00Z',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          metadata: '{}',
        },
      ];

      mockSwiftBridge.enable.mockRejectedValueOnce(
        new Error('ContactsHelper not available')
      );

      const mockDb = createMockDb(existingSyncStates);
      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      // Should not throw
      await expect(service.initialize()).resolves.not.toThrow();
    });

    it('should not fail initialization if syncStateRepo query throws', async () => {
      const mockDb = {
        isConnected: vi.fn().mockReturnValue(true),
        prepare: vi.fn().mockReturnValue({
          all: vi.fn().mockImplementation(() => {
            throw new Error('SQLITE_ERROR: no such table: apple_sync_state');
          }),
          run: vi.fn(),
          get: vi.fn(),
        }),
      };

      const mocks = createMockServices();
      const platformChecker = { isDarwin: vi.fn().mockReturnValue(true) };

      const service = new AppleContactsSyncService(
        mockDb as any,
        mocks.entityService as any,
        mocks.relationshipService as any,
        mocks.searchService as any,
        mocks.transactionManager as any,
        platformChecker
      );

      // Should not throw — error is caught and logged
      await expect(service.initialize()).resolves.not.toThrow();
      expect(mockSwiftBridge.enable).not.toHaveBeenCalled();
    });
  });
});
