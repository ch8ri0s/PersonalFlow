// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Plugin Tests (Story 36.2)
 *
 * Covers:
 * - Platform guard (non-macOS exits early)
 * - Database guard (missing ctx.db throws clearly)
 * - Rollback on load failure (partial state cleaned up)
 * - Graceful onUnload
 * - healthCheck behavior across states
 *
 * Story 53.6: the AppleScript-scan / MacContactsChangeDetector construction
 * this file used to guard (`getMacContactsBridge()` returning null) was
 * removed along with those modules — `onLoad()` now builds the engine
 * composition (mocked here via `composeAppleSyncEngine`) instead.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Module-level mutable references so individual tests can override constructor
// behavior. These are captured inside vi.mock factories via vi.hoisted().
const mocks = vi.hoisted(() => {
  return {
    syncServiceImpl: null as any,
    schedulerImpl: null as any,
    registerHandlersImpl: null as any,
    composeEngineImpl: null as any,
    writeBackTapDeps: null as any,
  };
});

// Mock every heavy plugin-internal module. We use `class Mock` inside the
// factory (per MEMORY.md) so `new` works; individual tests can override
// behavior by mutating `mocks.*Impl`.
vi.mock(
  '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService',
  () => ({
    AppleContactsSyncService: class {
      constructor(...args: unknown[]) {
        if (mocks.syncServiceImpl) {
          return mocks.syncServiceImpl(...args);
        }
        return {
          setSettingsService: vi.fn(),
          setWriteBackRepo: vi.fn(),
          setSyncConnector: vi.fn(),
          initialize: vi.fn().mockResolvedValue(undefined),
          getStatus: vi.fn().mockResolvedValue({
            success: true,
            data: { connected: true },
          }),
          // Story 62.4: the engine-run gate consults this before every pass.
          checkMacContactsConsent: vi.fn().mockResolvedValue('allow'),
        };
      }
    },
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/services/WriteBackQueueService',
  () => ({ WriteBackQueueService: class {} })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler',
  () => ({
    AppleContactsAutoSyncScheduler: class {
      constructor(...args: unknown[]) {
        if (mocks.schedulerImpl) {
          return mocks.schedulerImpl(...args);
        }
        return {
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn(),
        };
      }
    },
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository',
  () => ({ AppleSyncStateRepository: class {} })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository',
  () => ({ WriteBackQueueRepository: class {} })
);
vi.mock('../../../../src/repositories/ContactSourceRecordRepository', () => ({
  ContactSourceRecordRepository: class {},
}));
vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => ({
        disable: vi.fn().mockResolvedValue(undefined),
      })),
    },
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge',
  () => ({
    createAppleChangeHistoryBridge: vi.fn(() => ({
      getChanges: vi.fn().mockResolvedValue({ events: [], new_token: null }),
      on: vi.fn(),
      off: vi.fn(),
      enable: vi.fn().mockResolvedValue(undefined),
      disable: vi.fn().mockResolvedValue(undefined),
    })),
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine',
  () => ({
    composeAppleSyncEngine: vi.fn((...args: unknown[]) => {
      if (mocks.composeEngineImpl) {
        return mocks.composeEngineImpl(...args);
      }
      return Promise.resolve({
        engine: { run: vi.fn() },
        connector: { upload: vi.fn(), deleteRemote: vi.fn() },
        tokenStore: { load: vi.fn(), save: vi.fn() },
        refreshConflictPolicy: vi.fn().mockResolvedValue(undefined),
        // Story 53.7 review P4: the broadcast gate reads this per run.
        conflictSink: { autoResolvedCount: 0 },
        drainCreatedEntityIds: vi.fn(() => []),
        drainUpdatedEntityIds: vi.fn(() => []),
      });
    }),
    runAppleSyncOnce: vi.fn().mockResolvedValue({
      applied: 0,
      conflicts: 0,
      skipped: 0,
      failed: 0,
      aborted: null,
    }),
    makeDefaultEntityResolver: vi.fn(() => ({ resolveEntityId: vi.fn() })),
    wireChangeNotificationTrigger: vi.fn(() => vi.fn()),
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/connector/AppleContactsConnector',
  () => ({
    AppleContactsConnector: class {
      metadata = { name: 'apple_contacts', displayName: 'Apple Contacts' };
    },
  })
);
vi.mock(
  '../../../../src/plugins/apple-contacts/handlers/macContactHandlers',
  () => ({
    registerMacContactHandlers: vi.fn((...args: unknown[]) => {
      if (mocks.registerHandlersImpl) {
        return mocks.registerHandlersImpl(...args);
      }
    }),
  })
);
vi.mock('../../../../src/utils/PlatformChecker', () => ({
  PlatformChecker: class {},
}));
// AC10: capture the tap's injected deps so the tap -> runner -> gated-engine
// chain can be exercised without a real KG edit.
vi.mock(
  '../../../../src/plugins/apple-contacts/sync/AppleWriteBackTap',
  () => ({
    AppleWriteBackTap: class {
      onEntityChange = vi.fn();
      constructor(deps: unknown) {
        mocks.writeBackTapDeps = deps;
      }
    },
  })
);

import { AppleContactsPlugin } from '../../../../src/plugins/apple-contacts/index';
import { runAppleSyncOnce } from '../../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import { createAppleChangeHistoryBridge } from '../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge';
import { logger } from '../../../../src/utils/logger';
import type { PluginContext } from '../../../../src/plugins/core/types';

function createMockElectronContext(
  overrides: Partial<PluginContext> = {}
): PluginContext {
  const ipcFactory = {
    getMetrics: vi.fn().mockReturnValue({ registeredChannels: [] }),
    unregister: vi.fn(),
  };
  const connectorRegistry = {
    register: vi.fn(),
    unregister: vi.fn(),
  };
  return {
    entityService: { onEntityEvent: vi.fn() } as any,
    relationshipService: {} as any,
    searchService: {} as any,
    transactionManager: {} as any,
    settings: { get: vi.fn(), set: vi.fn() } as any,
    onEntityChange: vi.fn(() => vi.fn()) as any,
    ipcFactory: ipcFactory as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: false }),
      setSetting: vi.fn().mockResolvedValue({ success: true }),
    } as any,
    suggestionRepository: {} as any,
    auditLogService: null,
    consentService: { getConsent: vi.fn() } as any,
    activityRegistryService: null,
    db: {} as any,
    connectorRegistry: connectorRegistry as any,
    secureStorage: {} as any,
    contactWorkflowService: {} as any,
    oauth: {} as any,
    httpServer: {} as any,
    electron: {} as any,
    graphChangePort: { emit: vi.fn() },
    secureConfig: {} as any,
    ...overrides,
  };
}

describe('AppleContactsPlugin', () => {
  const originalPlatform = process.platform;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.syncServiceImpl = null;
    mocks.schedulerImpl = null;
    mocks.registerHandlersImpl = null;
    mocks.composeEngineImpl = null;
    mocks.writeBackTapDeps = null;
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  describe('Platform guard (AC6)', () => {
    it('returns early without initializing on non-macOS', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);

      expect(plugin.appleSyncService).toBeNull();
      expect(plugin.writeBackQueueService).toBeNull();
      expect(plugin.autoSyncScheduler).toBeNull();
      expect(ctx.connectorRegistry.register).not.toHaveBeenCalled();
    });

    it('healthCheck reports "requires macOS" on non-macOS', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const health = await plugin.healthCheck();

      expect(health.ok).toBe(false);
      expect(health.message).toBe('Apple Contacts requires macOS');
    });
  });

  describe('Database guard (code review P2)', () => {
    it('throws a clear error when ctx.db is null', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({ db: null });

      await expect(plugin.onLoad(ctx)).rejects.toThrow(/requires ctx\.db/i);
      expect(plugin.appleSyncService).toBeNull();
    });
  });

  describe('Host consent injection (M3)', () => {
    it('passes PluginContext.consentService into AppleContactsSyncService', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const consentService = { getConsent: vi.fn() };
      let constructorArgs: unknown[] = [];
      mocks.syncServiceImpl = (...args: unknown[]) => {
        constructorArgs = args;
        return {
          setSettingsService: vi.fn(),
          setWriteBackRepo: vi.fn(),
          setSyncConnector: vi.fn(),
          initialize: vi.fn().mockResolvedValue(undefined),
          getStatus: vi.fn().mockResolvedValue({
            success: true,
            data: { connected: true },
          }),
          checkMacContactsConsent: vi.fn().mockResolvedValue('allow'),
        };
      };

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({
        consentService: consentService as PluginContext['consentService'],
      });
      await plugin.onLoad(ctx);

      expect(constructorArgs[6]).toBe(consentService);
    });
  });

  describe('Rollback on load failure (code review P3)', () => {
    it('unregisters connector and handlers when autoSyncScheduler.start() throws', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      mocks.schedulerImpl = () => ({
        start: vi.fn().mockRejectedValue(new Error('scheduler start failed')),
        stop: vi.fn(),
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();

      await expect(plugin.onLoad(ctx)).rejects.toThrow(
        'scheduler start failed'
      );

      // Rollback must have cleared all state
      expect(plugin.appleSyncService).toBeNull();
      expect(plugin.autoSyncScheduler).toBeNull();
    });

    it('rolls back connector registration when IPC handler registration fails', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      mocks.registerHandlersImpl = () => {
        throw new Error('handler registration failed');
      };

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();

      await expect(plugin.onLoad(ctx)).rejects.toThrow(
        'handler registration failed'
      );

      // Connector was registered before handlers → rollback must unregister it
      expect(ctx.connectorRegistry.unregister).toHaveBeenCalledWith(
        'apple_contacts'
      );
      expect(plugin.appleSyncService).toBeNull();
    });
  });

  describe('Successful load and unload (AC2, AC5)', () => {
    it('registers connector using metadata.name, not plugin name (code review P1)', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);

      expect(ctx.connectorRegistry.register).toHaveBeenCalledTimes(1);
      const registeredConnector = (ctx.connectorRegistry.register as any).mock
        .calls[0][0];
      expect(registeredConnector.metadata.name).toBe('apple_contacts');

      // onUnload must use the SAME name
      await plugin.onUnload();
      expect(ctx.connectorRegistry.unregister).toHaveBeenCalledWith(
        'apple_contacts'
      );
    });

    it('captures registered channels dynamically from ipcFactory (code review P5)', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const registeredChannels = [
        'macContacts:getStatus',
        'macContacts:import',
        'macContacts:sync',
      ];
      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();
      let callCount = 0;
      (ctx.ipcFactory.getMetrics as any).mockImplementation(() => {
        callCount++;
        // First call (before registration) returns empty; subsequent calls include channels
        return {
          registeredChannels: callCount === 1 ? [] : registeredChannels,
        };
      });

      await plugin.onLoad(ctx);
      await plugin.onUnload();

      // Each captured channel must be unregistered on unload
      for (const channel of registeredChannels) {
        expect(ctx.ipcFactory.unregister).toHaveBeenCalledWith(channel);
      }
    });

    it('DW-1326: wires openSystemUrl to the host shell opener', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });
      let hooks: { openSystemUrl?: (url: string) => Promise<void> } = {};
      mocks.registerHandlersImpl = (...args: unknown[]) => {
        hooks = args[2] as typeof hooks;
      };
      const openExternalUrl = vi.fn().mockResolvedValue(undefined);
      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({
        electron: { sendToRenderer: vi.fn(), openExternalUrl },
      } as any);

      await plugin.onLoad(ctx);
      await hooks.openSystemUrl!('x-apple.systempreferences:pane');

      expect(openExternalUrl).toHaveBeenCalledWith(
        'x-apple.systempreferences:pane'
      );
      await plugin.onUnload();
    });

    it('onUnload clears all services to null', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);
      expect(plugin.appleSyncService).not.toBeNull();

      await plugin.onUnload();
      expect(plugin.appleSyncService).toBeNull();
      expect(plugin.writeBackQueueService).toBeNull();
      expect(plugin.autoSyncScheduler).toBeNull();
    });
  });

  describe('graph-change announcement after an engine sync run (hardening B2, AD-28)', () => {
    // Project rule: mutations must announce themselves. The engine sync writes
    // contacts through AppleLocalStore (bypassing the entity facade), so a
    // completed pass that applied changes must emit through the host's
    // `ctx.graphChangePort` (never `sendToRenderer('kg:change')`, AD-8) or
    // open views stay stale until a manual refresh.
    const neverSendToRenderer = vi.fn().mockResolvedValue(undefined);

    function setupDarwin(): void {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });
    }

    async function loadPluginCapturingScheduler(emit: any): Promise<{
      detectChanges: () => Promise<unknown>;
    }> {
      let capturedDeps: any = null;
      mocks.schedulerImpl = (deps: any) => {
        capturedDeps = deps;
        return {
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn(),
        };
      };
      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({
        electron: { sendToRenderer: neverSendToRenderer } as any,
        graphChangePort: { emit },
      });
      await plugin.onLoad(ctx);
      return {
        detectChanges: () => capturedDeps.changeService.detectChanges(),
      };
    }

    it('announces contacts when a sync pass applied > 0 changes', async () => {
      setupDarwin();
      const emit = vi.fn();
      const { detectChanges } = await loadPluginCapturingScheduler(emit);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 2,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 3 } });
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['apple-sync'],
      });
      expect(neverSendToRenderer).not.toHaveBeenCalled();
    });

    it('announces nothing when the sync pass applied nothing', async () => {
      setupDarwin();
      const emit = vi.fn();
      const { detectChanges } = await loadPluginCapturingScheduler(emit);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 0,
        skipped: 4,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 0 } });
      expect(emit).not.toHaveBeenCalled();
    });

    // Review P4 (MED): a prefer_local/prefer_remote policy run mutates
    // contact data via PolicyDrivenConflictSink.record() while only
    // incrementing summary.conflicts (never summary.applied) -- gating the
    // broadcast on applied > 0 alone silently dropped it for every
    // auto-resolved conflict.
    it('announces contacts when applied === 0 but a conflict was auto-resolved this run', async () => {
      setupDarwin();
      const emit = vi.fn();
      mocks.composeEngineImpl = () =>
        Promise.resolve({
          engine: { run: vi.fn() },
          connector: { upload: vi.fn(), deleteRemote: vi.fn() },
          tokenStore: { load: vi.fn(), save: vi.fn() },
          refreshConflictPolicy: vi.fn().mockResolvedValue(undefined),
          conflictSink: { autoResolvedCount: 1 },
          drainCreatedEntityIds: vi.fn(() => []),
          drainUpdatedEntityIds: vi.fn(() => []),
        });
      const { detectChanges } = await loadPluginCapturingScheduler(emit);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 1 } });
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['apple-sync'],
      });
      expect(neverSendToRenderer).not.toHaveBeenCalled();
    });

    describe('duplicate check for engine-created contacts (DW-282)', () => {
      async function loadWith(
        createdIds: string[],
        contactDedup: PluginContext['contactDedup'],
        updatedIds: string[] = []
      ): Promise<() => Promise<unknown>> {
        mocks.composeEngineImpl = () =>
          Promise.resolve({
            engine: { run: vi.fn() },
            connector: { upload: vi.fn(), deleteRemote: vi.fn() },
            tokenStore: { load: vi.fn(), save: vi.fn() },
            refreshConflictPolicy: vi.fn().mockResolvedValue(undefined),
            conflictSink: { autoResolvedCount: 0 },
            drainCreatedEntityIds: vi.fn(() => createdIds),
            drainUpdatedEntityIds: vi.fn(() => updatedIds),
          });
        let capturedDeps: any = null;
        mocks.schedulerImpl = (deps: any) => {
          capturedDeps = deps;
          return {
            start: vi.fn().mockResolvedValue(undefined),
            stop: vi.fn(),
          };
        };
        const plugin = new AppleContactsPlugin();
        await plugin.onLoad(createMockElectronContext({ contactDedup }));
        return () => capturedDeps.changeService.detectChanges();
      }

      it('hands the contacts the run created to the host check without holding the run', async () => {
        setupDarwin();
        // Never settles: the run result must not wait for the check.
        const checkNewContacts = vi.fn(() => new Promise<void>(() => {}));
        const detectChanges = await loadWith(['new-1', 'new-2'], {
          checkNewContacts,
          rekeyContacts: vi.fn().mockResolvedValue(undefined),
        });
        vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
          applied: 2,
          conflicts: 0,
          skipped: 0,
          failed: 0,
          aborted: null,
        } as any);

        const result = await detectChanges();

        expect(result).toEqual({ success: true, data: { total: 2 } });
        expect(checkNewContacts).toHaveBeenCalledWith(['new-1', 'new-2']);
      });

      it('skips the check when the run created no contact', async () => {
        setupDarwin();
        const checkNewContacts = vi.fn().mockResolvedValue(undefined);
        const rekeyContacts = vi.fn().mockResolvedValue(undefined);
        const detectChanges = await loadWith([], {
          checkNewContacts,
          rekeyContacts,
        });

        await detectChanges();

        expect(checkNewContacts).not.toHaveBeenCalled();
        expect(rekeyContacts).not.toHaveBeenCalled();
      });

      it('re-keys the existing contacts the run updated, without a duplicate check (DW-302)', async () => {
        setupDarwin();
        const checkNewContacts = vi.fn().mockResolvedValue(undefined);
        // Never settles: the run result must not wait for the re-key.
        const rekeyContacts = vi.fn(() => new Promise<void>(() => {}));
        const detectChanges = await loadWith(
          [],
          { checkNewContacts, rekeyContacts },
          ['existing-1']
        );
        vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
          applied: 1,
          conflicts: 0,
          skipped: 0,
          failed: 0,
          aborted: null,
        } as any);

        const result = await detectChanges();

        expect(result).toEqual({ success: true, data: { total: 1 } });
        expect(rekeyContacts).toHaveBeenCalledWith(['existing-1']);
        expect(checkNewContacts).not.toHaveBeenCalled();
      });

      it('completes the run as before when no port is wired', async () => {
        setupDarwin();
        const detectChanges = await loadWith(['new-1'], null);
        vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
          applied: 1,
          conflicts: 0,
          skipped: 0,
          failed: 0,
          aborted: null,
        } as any);

        await expect(detectChanges()).resolves.toEqual({
          success: true,
          data: { total: 1 },
        });
      });
    });

    it('announces nothing for a review-only run that left a conflict open (no auto-resolution)', async () => {
      setupDarwin();
      const emit = vi.fn();
      // Default composeEngineImpl composition's conflictSink.autoResolvedCount
      // stays 0 -- nothing was auto-resolved, the conflict is just open.
      const { detectChanges } = await loadPluginCapturingScheduler(emit);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 1 } });
      expect(emit).not.toHaveBeenCalled();
    });

    // An empty-side rail held the pass (nothing written): the reason --
    // including DW-46's full-resync-empty -- must reach the log.
    it.each(['storage-empty', 'full-resync-empty'] as const)(
      'a %s abort reports failure, announces nothing, and logs its reason',
      async (reason) => {
        setupDarwin();
        const emit = vi.fn();
        const warn = vi
          .spyOn(logger, 'warn')
          .mockImplementation(() => undefined);
        try {
          const { detectChanges } = await loadPluginCapturingScheduler(emit);

          vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
            applied: 0,
            conflicts: 0,
            skipped: 0,
            failed: 0,
            aborted: { reason, source: 'apple', side: 'remote' },
          } as any);

          const result = await detectChanges();

          expect(result).toEqual({ success: false });
          expect(emit).not.toHaveBeenCalled();
          expect(warn).toHaveBeenCalledWith(
            'Apple engine sync aborted (empty-side safety rail)',
            { reason, side: 'remote' }
          );
        } finally {
          warn.mockRestore();
        }
      }
    );

    // Story 62.4 (AC4, AC9): a refusing mac_contacts consent must gate the
    // ENGINE run too — no pull, no upload, no broadcast — while returning a
    // clean result so the scheduler keeps ticking (re-grant resumes).
    //
    // AC3: this entrypoint returns `{ success: boolean }`, NOT a
    // ServiceResult, so the refusal code cannot be returned. It is logged.
    describe.each([
      [
        'an explicit revocation / a SEALED store with no record',
        'CONSENT_REQUIRED',
      ],
      ['an unreadable consent store or seal', 'CONSENT_UNAVAILABLE'],
    ])('engine gate — %s', (_label, decision) => {
      it(`skips the engine pass entirely and logs code ${decision}`, async () => {
        setupDarwin();
        const emit = vi.fn();
        const checkMacContactsConsent = vi.fn().mockResolvedValue(decision);
        mocks.syncServiceImpl = () => ({
          setSettingsService: vi.fn(),
          setWriteBackRepo: vi.fn(),
          setSyncConnector: vi.fn(),
          initialize: vi.fn().mockResolvedValue(undefined),
          getStatus: vi
            .fn()
            .mockResolvedValue({ success: true, data: { connected: true } }),
          checkMacContactsConsent,
        });
        const info = vi
          .spyOn(logger, 'info')
          .mockImplementation(() => undefined);
        const { detectChanges } = await loadPluginCapturingScheduler(emit);
        vi.mocked(runAppleSyncOnce).mockClear();
        // onLoad's change-watch start consults (and logs) the same gate.
        checkMacContactsConsent.mockClear();
        info.mockClear();

        const result = await detectChanges();

        expect(result).toEqual({ success: false });
        expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
        expect(runAppleSyncOnce).not.toHaveBeenCalled();
        expect(emit).not.toHaveBeenCalled();
        // The code is LOGGED because it cannot be returned here.
        const refusalLogs = info.mock.calls.filter((call) =>
          String(call[0]).includes('mac_contacts consent refused')
        );
        expect(refusalLogs).toHaveLength(1);
        expect(refusalLogs[0][1]).toEqual({ code: decision });
      });
    });

    // AC10 — AppleWriteBackTap stays UNGATED on consent (it writes only to
    // `contact_source_records`, a PersonalFLOW table), and the chain that
    // makes that safe is pinned here: the tap's `triggerSync` is the runner's
    // notify, and the runner's callback is `runEngineOnce`, which refuses.
    // If a future refactor ever has the tap upload directly, this goes red.
    it('AC10: a tap-triggered sync still routes through the consent-gated engine run', async () => {
      setupDarwin();
      vi.useFakeTimers();
      try {
        const emit = vi.fn();
        const checkMacContactsConsent = vi
          .fn()
          .mockResolvedValue('CONSENT_REQUIRED');
        mocks.syncServiceImpl = () => ({
          setSettingsService: vi.fn(),
          setWriteBackRepo: vi.fn(),
          setSyncConnector: vi.fn(),
          initialize: vi.fn().mockResolvedValue(undefined),
          getStatus: vi
            .fn()
            .mockResolvedValue({ success: true, data: { connected: true } }),
          checkMacContactsConsent,
        });
        await loadPluginCapturingScheduler(emit);
        vi.mocked(runAppleSyncOnce).mockClear();

        // The tap receives a `triggerSync` dep, not an upload port — proof it
        // cannot reach Apple except through the gated engine.
        expect(mocks.writeBackTapDeps).toBeTruthy();
        expect(typeof mocks.writeBackTapDeps.triggerSync).toBe('function');
        expect(mocks.writeBackTapDeps).not.toHaveProperty('connector');

        mocks.writeBackTapDeps.triggerSync();
        await vi.advanceTimersByTimeAsync(2000);

        expect(checkMacContactsConsent).toHaveBeenCalled();
        expect(runAppleSyncOnce).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    // DW-160 (FR32/FR33): the per-write gate's consent half is a compose dep
    // bound lazily to the live sync service, and a pass whose writes were
    // deferred says so in the log.
    describe('upload-side write gate wiring (DW-160)', () => {
      function syncServiceWithConsent(checkMacContactsConsent: unknown) {
        return () => ({
          setSettingsService: vi.fn(),
          setWriteBackRepo: vi.fn(),
          setSyncConnector: vi.fn(),
          initialize: vi.fn().mockResolvedValue(undefined),
          getStatus: vi
            .fn()
            .mockResolvedValue({ success: true, data: { connected: true } }),
          checkMacContactsConsent,
        });
      }

      it('hands compose a consent check that delegates to the sync service, and fails closed after unload', async () => {
        setupDarwin();
        const checkMacContactsConsent = vi
          .fn()
          .mockResolvedValue('CONSENT_REQUIRED');
        mocks.syncServiceImpl = syncServiceWithConsent(checkMacContactsConsent);
        let composeDeps: any = null;
        mocks.composeEngineImpl = (deps: unknown) => {
          composeDeps = deps;
          return Promise.resolve({
            engine: { run: vi.fn() },
            connector: { upload: vi.fn(), deleteRemote: vi.fn() },
            tokenStore: { load: vi.fn(), save: vi.fn() },
            refreshConflictPolicy: vi.fn().mockResolvedValue(undefined),
            conflictSink: { autoResolvedCount: 0 },
            drainCreatedEntityIds: vi.fn(() => []),
            drainUpdatedEntityIds: vi.fn(() => []),
          });
        };
        const plugin = new AppleContactsPlugin();
        const ctx = createMockElectronContext();
        await plugin.onLoad(ctx);
        expect(composeDeps.settings).toBe(ctx.settingsService);
        checkMacContactsConsent.mockClear();

        await expect(composeDeps.checkMacContactsConsent()).resolves.toBe(
          'CONSENT_REQUIRED'
        );
        checkMacContactsConsent.mockResolvedValueOnce('allow');
        await expect(composeDeps.checkMacContactsConsent()).resolves.toBe(
          'allow'
        );
        expect(checkMacContactsConsent).toHaveBeenCalledTimes(2); // per call

        await plugin.onUnload();
        await expect(composeDeps.checkMacContactsConsent()).resolves.toBe(
          'CONSENT_UNAVAILABLE'
        );
        expect(checkMacContactsConsent).toHaveBeenCalledTimes(2);
      });

      it('logs the deferred count when the gate held local changes back, and stays quiet otherwise', async () => {
        setupDarwin();
        const emit = vi.fn();
        const info = vi
          .spyOn(logger, 'info')
          .mockImplementation(() => undefined);
        const { detectChanges } = await loadPluginCapturingScheduler(emit);
        const deferredLogs = () =>
          info.mock.calls.filter((call) =>
            String(call[0]).includes('deferred local changes')
          );

        vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
          applied: 1,
          conflicts: 0,
          skipped: 0,
          failed: 0,
          deferred: 2,
          aborted: null,
        } as any);
        const result = await detectChanges();

        expect(result).toEqual({ success: true, data: { total: 1 } });
        expect(deferredLogs()).toHaveLength(1);
        expect(deferredLogs()[0][1]).toEqual({ deferred: 2 });

        vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
          applied: 0,
          conflicts: 0,
          skipped: 1,
          failed: 0,
          deferred: 0,
          aborted: null,
        } as any);
        await detectChanges();
        expect(deferredLogs()).toHaveLength(1); // no new log
      });
    });
  });

  describe('KG-edit tap + live change watch (Story 53.7 AC1/AC4)', () => {
    function setupDarwin(): void {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });
    }

    /** Capture the bridge instance the plugin builds so we can assert enable(). */
    function captureBridge(): { getEnable: () => any; getOn: () => any } {
      const bridge = {
        getChanges: vi.fn().mockResolvedValue({ events: [], new_token: null }),
        on: vi.fn(),
        off: vi.fn(),
        enable: vi.fn().mockResolvedValue(undefined),
        disable: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(createAppleChangeHistoryBridge).mockReturnValue(bridge as any);
      return { getEnable: () => bridge.enable, getOn: () => bridge.on };
    }

    it('subscribes the tap and the consent watcher via ctx.onEntityChange and unsubscribes both on unload', async () => {
      setupDarwin();
      const unsubscribeTap = vi.fn();
      const unsubscribeConsent = vi.fn();
      const onEntityChange = vi
        .fn()
        .mockReturnValueOnce(unsubscribeTap)
        .mockReturnValueOnce(unsubscribeConsent);
      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({ onEntityChange } as any);

      await plugin.onLoad(ctx);
      // The KG-edit tap, then the DW-260/DW-262 mac_contacts consent watcher.
      expect(onEntityChange).toHaveBeenCalledTimes(2);
      expect(typeof onEntityChange.mock.calls[0][0]).toBe('function');
      expect(typeof onEntityChange.mock.calls[1][0]).toBe('function');

      await plugin.onUnload();
      expect(unsubscribeTap).toHaveBeenCalledTimes(1);
      expect(unsubscribeConsent).toHaveBeenCalledTimes(1);
    });

    /** Sync service whose consent verdict and TCC status a test can flip. */
    function watchSyncService(
      decision: string,
      permissionStatus: string
    ): {
      checkMacContactsConsent: ReturnType<typeof vi.fn>;
      getPermissionStatus: ReturnType<typeof vi.fn>;
    } {
      const checkMacContactsConsent = vi.fn().mockResolvedValue(decision);
      const getPermissionStatus = vi.fn().mockResolvedValue({
        success: true,
        data: { status: permissionStatus },
      });
      mocks.syncServiceImpl = () => ({
        setSettingsService: vi.fn(),
        setWriteBackRepo: vi.fn(),
        setSyncConnector: vi.fn(),
        initialize: vi.fn().mockResolvedValue(undefined),
        getStatus: vi
          .fn()
          .mockResolvedValue({ success: true, data: { connected: true } }),
        getPermissionStatus,
        checkMacContactsConsent,
      });
      return { checkMacContactsConsent, getPermissionStatus };
    }

    /** Load the plugin and expose the scheduler's engine-run entrypoint. */
    async function loadWithEngineRun(): Promise<{
      plugin: AppleContactsPlugin;
      runEngine: () => Promise<unknown>;
    }> {
      let capturedDeps: any = null;
      mocks.schedulerImpl = (deps: any) => {
        capturedDeps = deps;
        return { start: vi.fn().mockResolvedValue(undefined), stop: vi.fn() };
      };
      const plugin = new AppleContactsPlugin();
      await plugin.onLoad(
        createMockElectronContext({
          electron: { sendToRenderer: vi.fn() } as any,
        })
      );
      return {
        plugin,
        runEngine: () => capturedDeps.changeService.detectChanges(),
      };
    }

    it('enables the change-history watch when Contacts permission is granted', async () => {
      setupDarwin();
      const { getEnable, getOn } = captureBridge();
      watchSyncService('allow', 'authorized');

      const plugin = new AppleContactsPlugin();
      await plugin.onLoad(createMockElectronContext());

      expect(getEnable()).toHaveBeenCalledTimes(1);
      // The 'changed' listener is wired to the debounced trigger.
      expect(getOn()).toHaveBeenCalledWith('changed', expect.any(Function));
    });

    it('degrades to poll-only (no watch) when permission is denied', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      watchSyncService('allow', 'denied');

      const plugin = new AppleContactsPlugin();
      await plugin.onLoad(createMockElectronContext());

      expect(getEnable()).not.toHaveBeenCalled();
    });

    // DW-208: authorize + watchChanges reach the real address book, so the
    // mac_contacts gate is read before any bridge-reaching call.
    describe.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'])(
      'consent refused at onLoad (%s)',
      (decision) => {
        it('starts no watch, never asks TCC, logs the code, and still loads', async () => {
          setupDarwin();
          const { getEnable } = captureBridge();
          const { getPermissionStatus } = watchSyncService(
            decision,
            'authorized'
          );
          const info = vi
            .spyOn(logger, 'info')
            .mockImplementation(() => undefined);

          const plugin = new AppleContactsPlugin();
          await expect(
            plugin.onLoad(createMockElectronContext())
          ).resolves.toBeUndefined();

          expect(getEnable()).not.toHaveBeenCalled();
          expect(getPermissionStatus).not.toHaveBeenCalled();
          const refusalLogs = info.mock.calls.filter((call) =>
            String(call[0]).includes('change-history watch not started')
          );
          expect(refusalLogs).toHaveLength(1);
          expect(refusalLogs[0][1]).toEqual({ code: decision });
          expect(plugin.appleSyncService).not.toBeNull();
        });
      }
    );

    it('a consented engine run enables a watch refused at onLoad, exactly once', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      const { checkMacContactsConsent } = watchSyncService(
        'CONSENT_REQUIRED',
        'authorized'
      );
      const { runEngine } = await loadWithEngineRun();
      expect(getEnable()).not.toHaveBeenCalled();

      checkMacContactsConsent.mockResolvedValue('allow');
      await runEngine();
      expect(getEnable()).toHaveBeenCalledTimes(1);

      await runEngine();
      await runEngine();
      expect(getEnable()).toHaveBeenCalledTimes(1);
    });

    it('a consented engine run enables a watch TCC refused at onLoad, exactly once', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      const { getPermissionStatus } = watchSyncService('allow', 'denied');
      const { runEngine } = await loadWithEngineRun();
      expect(getEnable()).not.toHaveBeenCalled();

      getPermissionStatus.mockResolvedValue({
        success: true,
        data: { status: 'authorized' },
      });
      await runEngine();
      expect(getEnable()).toHaveBeenCalledTimes(1);

      await runEngine();
      expect(getEnable()).toHaveBeenCalledTimes(1);
    });

    it('a refused engine run returns before retrying the watch', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      const { checkMacContactsConsent, getPermissionStatus } = watchSyncService(
        'CONSENT_REQUIRED',
        'authorized'
      );
      const { runEngine } = await loadWithEngineRun();
      checkMacContactsConsent.mockClear();

      const result = await runEngine();

      expect(result).toEqual({ success: false });
      // Only the engine gate read consent -- the watch retry never ran.
      expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
      expect(getEnable()).not.toHaveBeenCalled();
      expect(getPermissionStatus).not.toHaveBeenCalled();
    });

    it('a failed watch start stays retryable on the next consented run', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      getEnable().mockRejectedValueOnce(new Error('helper spawn failed'));
      watchSyncService('allow', 'authorized');
      const { runEngine } = await loadWithEngineRun();
      expect(getEnable()).toHaveBeenCalledTimes(1);

      await runEngine();
      await runEngine();

      expect(getEnable()).toHaveBeenCalledTimes(2);
    });

    it('concurrent starts share one in-flight enable', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      const { checkMacContactsConsent } = watchSyncService(
        'CONSENT_REQUIRED',
        'authorized'
      );
      const { plugin } = await loadWithEngineRun();
      checkMacContactsConsent.mockResolvedValue('allow');

      const start = (plugin as any).enableChangeWatchIfPermitted.bind(plugin);
      await Promise.all([start(), start(), start()]);

      expect(getEnable()).toHaveBeenCalledTimes(1);
    });

    it('unload forgets a started watch, so a reload starts it again', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      watchSyncService('allow', 'authorized');
      const plugin = new AppleContactsPlugin();

      await plugin.onLoad(createMockElectronContext());
      await plugin.onUnload();
      await plugin.onLoad(createMockElectronContext());

      expect(getEnable()).toHaveBeenCalledTimes(2);
    });

    it('a rolled-back load forgets a started watch, so a retry starts it again', async () => {
      setupDarwin();
      const { getEnable } = captureBridge();
      watchSyncService('allow', 'authorized');
      mocks.registerHandlersImpl = () => {
        throw new Error('handler registration failed');
      };
      const plugin = new AppleContactsPlugin();

      await expect(plugin.onLoad(createMockElectronContext())).rejects.toThrow(
        'handler registration failed'
      );
      mocks.registerHandlersImpl = null;
      await plugin.onLoad(createMockElectronContext());

      expect(getEnable()).toHaveBeenCalledTimes(2);
    });

    // DW-260 / DW-262: the watch follows mac_contacts consent for the whole
    // session -- a revoke stops it (keeping the wake-up listener), a grant or
    // Grant Access starts it and the auto-sync poll.
    describe('consent follow-through (DW-260/DW-262)', () => {
      const SETTLE_MS = 250;

      function consentChange(integration: string, granted: boolean) {
        return {
          operation: 'updated' as const,
          entityId: `consent-${integration}`,
          entityType: 'Consent',
          entity: {
            id: `consent-${integration}`,
            type: 'Consent',
            properties: { integration_type: integration, granted },
          },
        };
      }

      /** A bridge whose watch seams the test can observe and hold open. */
      function watchBridge() {
        const bridge = {
          getChanges: vi
            .fn()
            .mockResolvedValue({ events: [], new_token: null }),
          on: vi.fn(),
          off: vi.fn(),
          enable: vi.fn().mockResolvedValue(undefined),
          stopWatching: vi.fn().mockResolvedValue(undefined),
          disable: vi.fn().mockResolvedValue(undefined),
        };
        vi.mocked(createAppleChangeHistoryBridge).mockReturnValue(
          bridge as any
        );
        return bridge;
      }

      /** Load the plugin, keeping every ctx.onEntityChange listener, the
       * scheduler, the engine-run entrypoint and the handler hooks. */
      async function load() {
        const listeners: Array<(change: unknown) => void> = [];
        const onEntityChange = vi.fn((listener: (c: unknown) => void) => {
          listeners.push(listener);
          return vi.fn();
        });
        const scheduler = {
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn(),
        };
        let schedulerDeps: any = null;
        mocks.schedulerImpl = (deps: any) => {
          schedulerDeps = deps;
          return scheduler;
        };
        let handlerArgs: unknown[] = [];
        mocks.registerHandlersImpl = (...args: unknown[]) => {
          handlerArgs = args;
        };
        const plugin = new AppleContactsPlugin();
        await plugin.onLoad(
          createMockElectronContext({
            onEntityChange,
            electron: { sendToRenderer: vi.fn() },
          } as any)
        );
        return {
          plugin,
          scheduler,
          runEngine: () => schedulerDeps.changeService.detectChanges(),
          hooks: handlerArgs[2] as {
            onPermissionGranted?: () => Promise<void>;
          },
          /** Deliver one entity change to every subscriber (tap + watcher). */
          emit: (change: unknown) => listeners.forEach((l) => l(change)),
        };
      }

      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      it('DW-260: a mac_contacts revoke stops the running watch without dropping its listener, and a re-grant restarts it', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { emit, scheduler } = await load();
        expect(bridge.enable).toHaveBeenCalledTimes(1);

        checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
        emit(consentChange('mac_contacts', false));
        // The re-read waits for the consent write to settle.
        expect(bridge.stopWatching).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
        // A stop, not a teardown: the wake-up listener stays wired.
        expect(bridge.disable).not.toHaveBeenCalled();
        expect(bridge.off).not.toHaveBeenCalled();
        // A refusal never starts the poll.
        expect(scheduler.start).toHaveBeenCalledTimes(1);

        checkMacContactsConsent.mockResolvedValue('allow');
        emit(consentChange('mac_contacts', true));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(bridge.enable).toHaveBeenCalledTimes(2);
        expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
      });

      it('DW-260: an unreadable consent store counts as refused (fail closed)', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { emit } = await load();

        checkMacContactsConsent.mockRejectedValue(new Error('store gone'));
        emit(consentChange('mac_contacts', true));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
      });

      it('ignores Consent writes for other integrations', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { emit } = await load();
        checkMacContactsConsent.mockClear();

        emit(consentChange('gmail', false));
        emit({
          ...consentChange('mac_contacts', false),
          entityType: 'Contact',
        });
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(checkMacContactsConsent).not.toHaveBeenCalled();
        expect(bridge.stopWatching).not.toHaveBeenCalled();
      });

      it('DW-260 backstop: a refused engine run stops a running watch, and the next consented run restarts it', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { runEngine } = await load();
        expect(bridge.enable).toHaveBeenCalledTimes(1);

        checkMacContactsConsent.mockResolvedValue('CONSENT_UNAVAILABLE');
        expect(await runEngine()).toEqual({ success: false });
        expect(bridge.stopWatching).toHaveBeenCalledTimes(1);

        checkMacContactsConsent.mockResolvedValue('allow');
        await runEngine();
        expect(bridge.enable).toHaveBeenCalledTimes(2);
      });

      it('a revoke landing while a start is in flight stops the watch only after the start finishes', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'CONSENT_REQUIRED',
          'authorized'
        );
        const { emit } = await load();
        let finishEnable: () => void = () => undefined;
        bridge.enable.mockImplementationOnce(
          () => new Promise<void>((resolve) => (finishEnable = resolve))
        );

        checkMacContactsConsent.mockResolvedValue('allow');
        emit(consentChange('mac_contacts', true));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);
        expect(bridge.enable).toHaveBeenCalledTimes(1); // held open

        checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
        emit(consentChange('mac_contacts', false));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);
        // The stop is queued behind the start, not run beside it.
        expect(bridge.stopWatching).not.toHaveBeenCalled();

        finishEnable();
        await vi.advanceTimersByTimeAsync(0);

        expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
      });

      it('a grant landing while a stop is in flight starts the watch only after the stop finishes', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { emit } = await load();
        let finishStop: () => void = () => undefined;
        bridge.stopWatching.mockImplementationOnce(
          () => new Promise<void>((resolve) => (finishStop = resolve))
        );

        checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
        emit(consentChange('mac_contacts', false));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);
        expect(bridge.stopWatching).toHaveBeenCalledTimes(1); // held open

        checkMacContactsConsent.mockResolvedValue('allow');
        emit(consentChange('mac_contacts', true));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);
        expect(bridge.enable).toHaveBeenCalledTimes(1); // only the onLoad start

        finishStop();
        await vi.advanceTimersByTimeAsync(0);

        expect(bridge.enable).toHaveBeenCalledTimes(2);
      });

      it('DW-262: a mid-session mac_contacts grant starts the watch and the auto-sync poll', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'CONSENT_REQUIRED',
          'authorized'
        );
        const { emit, scheduler } = await load();
        expect(bridge.enable).not.toHaveBeenCalled();
        expect(scheduler.start).toHaveBeenCalledTimes(1); // onLoad

        checkMacContactsConsent.mockResolvedValue('allow');
        emit(consentChange('mac_contacts', true));
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(bridge.enable).toHaveBeenCalledTimes(1);
        expect(scheduler.start).toHaveBeenCalledTimes(2);
      });

      it('DW-262: Grant Access starts the watch and the auto-sync poll once TCC is authorized', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { getPermissionStatus } = watchSyncService(
          'allow',
          'notDetermined'
        );
        const { hooks, scheduler } = await load();
        expect(bridge.enable).not.toHaveBeenCalled();

        getPermissionStatus.mockResolvedValue({
          success: true,
          data: { status: 'authorized' },
        });
        await hooks.onPermissionGranted!();

        expect(bridge.enable).toHaveBeenCalledTimes(1);
        expect(scheduler.start).toHaveBeenCalledTimes(2);
      });

      it('DW-262: Grant Access under a refused consent starts nothing', async () => {
        setupDarwin();
        const bridge = watchBridge();
        watchSyncService('CONSENT_REQUIRED', 'authorized');
        const { hooks, scheduler } = await load();

        await hooks.onPermissionGranted!();

        expect(bridge.enable).not.toHaveBeenCalled();
        expect(scheduler.start).toHaveBeenCalledTimes(1); // onLoad only
      });

      it('unload during an in-flight start never re-enables the torn-down bridge', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { getPermissionStatus } = watchSyncService(
          'allow',
          'notDetermined'
        );
        const { plugin, hooks } = await load();
        let answer!: (value: unknown) => void;
        getPermissionStatus.mockReturnValueOnce(
          new Promise((resolve) => (answer = resolve))
        );

        const granted = hooks.onPermissionGranted!();
        await vi.advanceTimersByTimeAsync(0);
        await plugin.onUnload();
        answer({ success: true, data: { status: 'authorized' } });
        await granted;

        expect(bridge.disable).toHaveBeenCalledTimes(1);
        expect(bridge.enable).not.toHaveBeenCalled();
      });

      it('unload cancels a pending consent re-check', async () => {
        setupDarwin();
        const bridge = watchBridge();
        const { checkMacContactsConsent } = watchSyncService(
          'allow',
          'authorized'
        );
        const { plugin, emit } = await load();
        checkMacContactsConsent.mockClear();

        emit(consentChange('mac_contacts', false));
        await plugin.onUnload();
        await vi.advanceTimersByTimeAsync(SETTLE_MS);

        expect(checkMacContactsConsent).not.toHaveBeenCalled();
        expect(bridge.stopWatching).not.toHaveBeenCalled();
      });
    });
  });

  describe('healthCheck', () => {
    it('returns ok when service reports connected', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();
      await plugin.onLoad(ctx);

      const health = await plugin.healthCheck();
      expect(health.ok).toBe(true);
      expect(health.message).toMatch(/connected/i);
    });

    it('returns not-initialized before onLoad on darwin', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      const plugin = new AppleContactsPlugin();
      const health = await plugin.healthCheck();
      expect(health.ok).toBe(false);
      expect(health.message).toMatch(/not initialized/i);
    });

    it('returns error message when service throws', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      mocks.syncServiceImpl = () => ({
        setSettingsService: vi.fn(),
        setWriteBackRepo: vi.fn(),
        setSyncConnector: vi.fn(),
        initialize: vi.fn().mockResolvedValue(undefined),
        getStatus: vi
          .fn()
          .mockRejectedValue(new Error('bridge process crashed')),
      });

      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext();
      await plugin.onLoad(ctx);

      const health = await plugin.healthCheck();
      expect(health.ok).toBe(false);
      expect(health.message).toBe('bridge process crashed');
    });
  });
});
