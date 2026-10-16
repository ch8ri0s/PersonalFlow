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

  describe('kg:change broadcast after an engine sync run (hardening B2)', () => {
    // Project rule: mutations must broadcast. The engine sync writes contacts
    // through AppleLocalStore (bypassing dataService.query), so a completed
    // pass that applied changes must ping the renderer or open views stay
    // stale until a manual refresh.
    function setupDarwin(): void {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });
    }

    async function loadPluginCapturingScheduler(sendToRenderer: any): Promise<{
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
        electron: { sendToRenderer } as any,
      });
      await plugin.onLoad(ctx);
      return {
        detectChanges: () => capturedDeps.changeService.detectChanges(),
      };
    }

    it('broadcasts kg:change when a sync pass applied > 0 changes', async () => {
      setupDarwin();
      const sendToRenderer = vi.fn().mockResolvedValue(undefined);
      const { detectChanges } =
        await loadPluginCapturingScheduler(sendToRenderer);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 2,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 3 } });
      expect(sendToRenderer).toHaveBeenCalledTimes(1);
      expect(sendToRenderer).toHaveBeenCalledWith('kg:change', {
        entityType: 'contact',
        operation: 'updated',
        entityId: 'apple-sync',
      });
    });

    it('does not broadcast when the sync pass applied nothing', async () => {
      setupDarwin();
      const sendToRenderer = vi.fn().mockResolvedValue(undefined);
      const { detectChanges } =
        await loadPluginCapturingScheduler(sendToRenderer);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 0,
        skipped: 4,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 0 } });
      expect(sendToRenderer).not.toHaveBeenCalled();
    });

    // Review P4 (MED): a prefer_local/prefer_remote policy run mutates
    // contact data via PolicyDrivenConflictSink.record() while only
    // incrementing summary.conflicts (never summary.applied) -- gating the
    // broadcast on applied > 0 alone silently dropped it for every
    // auto-resolved conflict.
    it('broadcasts kg:change when applied === 0 but a conflict was auto-resolved this run', async () => {
      setupDarwin();
      const sendToRenderer = vi.fn().mockResolvedValue(undefined);
      mocks.composeEngineImpl = () =>
        Promise.resolve({
          engine: { run: vi.fn() },
          connector: { upload: vi.fn(), deleteRemote: vi.fn() },
          tokenStore: { load: vi.fn(), save: vi.fn() },
          refreshConflictPolicy: vi.fn().mockResolvedValue(undefined),
          conflictSink: { autoResolvedCount: 1 },
        });
      const { detectChanges } =
        await loadPluginCapturingScheduler(sendToRenderer);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 1 } });
      expect(sendToRenderer).toHaveBeenCalledTimes(1);
      expect(sendToRenderer).toHaveBeenCalledWith('kg:change', {
        entityType: 'contact',
        operation: 'updated',
        entityId: 'apple-sync',
      });
    });

    it('does not broadcast a review-only run that left a conflict open (no auto-resolution)', async () => {
      setupDarwin();
      const sendToRenderer = vi.fn().mockResolvedValue(undefined);
      // Default composeEngineImpl composition's conflictSink.autoResolvedCount
      // stays 0 -- nothing was auto-resolved, the conflict is just open.
      const { detectChanges } =
        await loadPluginCapturingScheduler(sendToRenderer);

      vi.mocked(runAppleSyncOnce).mockResolvedValueOnce({
        applied: 0,
        conflicts: 1,
        skipped: 0,
        failed: 0,
        aborted: null,
      } as any);

      const result = await detectChanges();

      expect(result).toEqual({ success: true, data: { total: 1 } });
      expect(sendToRenderer).not.toHaveBeenCalled();
    });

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
        const sendToRenderer = vi.fn().mockResolvedValue(undefined);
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
        const { detectChanges } =
          await loadPluginCapturingScheduler(sendToRenderer);
        vi.mocked(runAppleSyncOnce).mockClear();
        // onLoad's change-watch start consults (and logs) the same gate.
        checkMacContactsConsent.mockClear();
        info.mockClear();

        const result = await detectChanges();

        expect(result).toEqual({ success: false });
        expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
        expect(runAppleSyncOnce).not.toHaveBeenCalled();
        expect(sendToRenderer).not.toHaveBeenCalled();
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
        const sendToRenderer = vi.fn().mockResolvedValue(undefined);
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
        await loadPluginCapturingScheduler(sendToRenderer);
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
        const sendToRenderer = vi.fn().mockResolvedValue(undefined);
        const info = vi
          .spyOn(logger, 'info')
          .mockImplementation(() => undefined);
        const { detectChanges } =
          await loadPluginCapturingScheduler(sendToRenderer);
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

    it('subscribes the tap via ctx.onEntityChange and unsubscribes on unload', async () => {
      setupDarwin();
      const unsubscribe = vi.fn();
      const onEntityChange = vi.fn(() => unsubscribe);
      const plugin = new AppleContactsPlugin();
      const ctx = createMockElectronContext({ onEntityChange } as any);

      await plugin.onLoad(ctx);
      expect(onEntityChange).toHaveBeenCalledTimes(1);
      expect(typeof onEntityChange.mock.calls[0][0]).toBe('function');

      await plugin.onUnload();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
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

    // PR #966: the start captured the bridge before awaiting consent and TCC;
    // an unload during either await must not enable the discarded bridge.
    it.each(['consent', 'permission'] as const)(
      'an unload while the start awaits the %s read never enables the bridge',
      async (step) => {
        setupDarwin();
        const { getEnable } = captureBridge();
        const { checkMacContactsConsent, getPermissionStatus } =
          watchSyncService('CONSENT_REQUIRED', 'authorized');
        const { plugin } = await loadWithEngineRun();
        let release!: () => void;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        if (step === 'consent') {
          checkMacContactsConsent.mockImplementation(async () => {
            await held;
            return 'allow';
          });
        } else {
          checkMacContactsConsent.mockResolvedValue('allow');
          getPermissionStatus.mockImplementation(async () => {
            await held;
            return { success: true, data: { status: 'authorized' } };
          });
        }

        const start = (plugin as any).enableChangeWatchIfPermitted();
        // Let the start reach its held await before unloading.
        await vi.waitFor(() =>
          expect(
            step === 'consent' ? checkMacContactsConsent : getPermissionStatus
          ).toHaveBeenCalled()
        );
        await plugin.onUnload();
        release();
        await start;

        expect(getEnable()).not.toHaveBeenCalled();
      }
    );

    it('an unload while enable() is in flight disables the bridge it just enabled (PR #966)', async () => {
      setupDarwin();
      const bridge = {
        getChanges: vi.fn().mockResolvedValue({ events: [], new_token: null }),
        on: vi.fn(),
        off: vi.fn(),
        enable: vi.fn(),
        disable: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(createAppleChangeHistoryBridge).mockReturnValue(bridge as any);
      const { checkMacContactsConsent } = watchSyncService(
        'CONSENT_REQUIRED',
        'authorized'
      );
      const { plugin } = await loadWithEngineRun();
      checkMacContactsConsent.mockResolvedValue('allow');
      let finishEnable!: () => void;
      bridge.enable.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishEnable = resolve;
          })
      );

      const start = (plugin as any).startChangeWatch();
      await vi.waitFor(() => expect(bridge.enable).toHaveBeenCalled());
      await plugin.onUnload();
      bridge.disable.mockClear();
      finishEnable();

      await expect(start).resolves.toBe(false);
      expect(bridge.disable).toHaveBeenCalledTimes(1);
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
