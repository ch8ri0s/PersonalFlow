// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarPlugin tests — lifecycle + IPC channel registration.
 *
 * Mirrors AppleContactsPlugin.test.ts: heavy plugin-internal modules are
 * mocked at module level with `class Mock { constructor() { return impl } }`
 * so individual tests can override behavior via `mocks.*Impl`. No real DB,
 * no real fetch, no real keychain — every collaborator is stubbed.
 *
 * Covers (per spec):
 *   1. onLoad happy path → healthCheck returns { ok: true }
 *   2. onLoad throws clearly when ctx.db is null
 *   3. onLoad rolls back on connector failure (scheduler.start throws)
 *   4. healthCheck before load returns { ok: false }
 *   5. onUnload stops the scheduler
 *   6. onLoad captures exactly the 6 calendar:* channels registered
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Hoisted mock impls — tests mutate these to override constructor returns.
const mocks = vi.hoisted(() => ({
  connectorImpl: null as any,
  schedulerImpl: null as any,
  syncServiceImpl: null as any,
  storeImpl: null as any,
  registerHandlersImpl: null as any,
}));

// Mock factories — function constructors instead of classes-with-only-a-
// constructor (Sonar S6671 + S5829). Calling `new MockX(args)` invokes the
// function and the explicit object return replaces the implicit `this`.
function MockGoogleCalendarConnector(...args: unknown[]) {
  if (mocks.connectorImpl) return mocks.connectorImpl(...args);
  return {
    providerId: 'google' as const,
    listCalendars: vi.fn().mockResolvedValue([
      {
        externalId: 'cal-primary',
        displayName: 'Primary',
        isPrimary: true,
      },
    ]),
    pullEvents: vi.fn(),
    testConnection: vi.fn().mockResolvedValue({ ok: true }),
  };
}

function MockCalendarAutoSyncScheduler(...args: unknown[]) {
  if (mocks.schedulerImpl) return mocks.schedulerImpl(...args);
  return {
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn(),
    isRunning: vi.fn().mockReturnValue(false),
    enable: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn(),
  };
}

function MockCalendarSyncService(...args: unknown[]) {
  if (mocks.syncServiceImpl) return mocks.syncServiceImpl(...args);
  return {
    syncCalendar: vi.fn().mockResolvedValue({
      synced: 1,
      created: 1,
      updated: 0,
      cancelled: 0,
      attendeesLinked: 0,
      isFullResync: false,
    }),
  };
}

function MockSqliteCalendarSyncStateStore(...args: unknown[]) {
  if (mocks.storeImpl) return mocks.storeImpl(...args);
  return {
    getCursor: vi.fn().mockResolvedValue(null),
    saveCursor: vi.fn().mockResolvedValue(undefined),
    recordFailure: vi.fn().mockResolvedValue(undefined),
  };
}

vi.mock(
  '../../../../src/plugins/calendar/connectors/GoogleCalendarConnector',
  () => ({ GoogleCalendarConnector: MockGoogleCalendarConnector })
);

vi.mock(
  '../../../../src/plugins/calendar/services/CalendarAutoSyncScheduler',
  () => ({ CalendarAutoSyncScheduler: MockCalendarAutoSyncScheduler })
);

vi.mock('../../../../src/plugins/calendar-core/CalendarSyncService', () => ({
  CalendarSyncService: MockCalendarSyncService,
}));

vi.mock(
  '../../../../src/plugins/calendar-core/SqliteCalendarSyncStateStore',
  () => ({ SqliteCalendarSyncStateStore: MockSqliteCalendarSyncStateStore })
);

vi.mock('../../../../src/plugins/calendar/handlers/calendarHandlers', () => ({
  registerCalendarHandlers: vi.fn((...args: unknown[]) => {
    if (mocks.registerHandlersImpl) return mocks.registerHandlersImpl(...args);
  }),
}));

import { CalendarPlugin } from '../../../../src/plugins/calendar/index';
import { registerCalendarHandlers } from '../../../../src/plugins/calendar/handlers/calendarHandlers';
import type { PluginContext } from '../../../../src/plugins/core/types';
import { createRecordingGraphChangePort } from '../../../../src/services/kg/graphChange';
import { CONSENT_REQUIRED_CODE } from '../../../../src/services/kg/privacy/consentInterlock';

const CALENDAR_CHANNELS = [
  'calendar:connect',
  'calendar:disconnect',
  'calendar:getStatus',
  'calendar:syncNow',
  'calendar:listCalendars',
  'calendar:refresh',
];

interface MockCtxOptions {
  dbNull?: boolean;
  channelsAfterRegister?: string[];
  /** Override the gmail integration query (default returns one entity). */
  integrationEntities?: Array<{ id: string }>;
  /** Override stored token blob (default returns valid tokens). */
  storedTokens?: string | null;
}

function createMockElectronContext(opts: MockCtxOptions = {}): PluginContext {
  const {
    dbNull = false,
    channelsAfterRegister = CALENDAR_CHANNELS,
    integrationEntities = [{ id: 'integration-1' }],
    storedTokens = JSON.stringify({
      access_token: 'tok-access',
      refresh_token: 'tok-refresh',
      // 1 hour from now so the adapter returns the access_token as-is.
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    }),
  } = opts;

  let metricsCalls = 0;
  const ipcFactory = {
    getMetrics: vi.fn(() => {
      metricsCalls += 1;
      // First call (before register) returns empty; subsequent include channels.
      return {
        registeredChannels: metricsCalls === 1 ? [] : channelsAfterRegister,
      };
    }),
    unregister: vi.fn(),
    register: vi.fn(),
  };

  const entityService = {
    queryEntities: vi.fn().mockResolvedValue({
      success: true,
      data: { entities: integrationEntities },
    }),
  };

  const secureStorage = {
    getPassword: vi.fn().mockResolvedValue(storedTokens),
    setPassword: vi.fn().mockResolvedValue(undefined),
    deletePassword: vi.fn().mockResolvedValue(true),
  };

  return {
    entityService: entityService as any,
    relationshipService: {} as any,
    searchService: {} as any,
    transactionManager: {} as any,
    settings: { get: vi.fn(), set: vi.fn() } as any,
    ipcFactory: ipcFactory as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
    } as any,
    suggestionRepository: {} as any,
    auditLogService: null,
    consentService: { getConsent: vi.fn() } as any,
    activityRegistryService: null,
    db: dbNull ? null : ({} as any),
    connectorRegistry: { register: vi.fn(), unregister: vi.fn() } as any,
    secureStorage: secureStorage as any,
    contactWorkflowService: {} as any,
    oauth: {} as any,
    httpServer: {} as any,
    electron: {
      sendToRenderer: vi.fn().mockResolvedValue(undefined),
    } as any,
    graphChangePort: createRecordingGraphChangePort(),
    secureConfig: {
      getOAuthCredential: vi.fn().mockResolvedValue('configured-value'),
    } as any,
  };
}

describe('CalendarPlugin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.connectorImpl = null;
    mocks.schedulerImpl = null;
    mocks.syncServiceImpl = null;
    mocks.storeImpl = null;
    mocks.registerHandlersImpl = null;
  });

  describe('onLoad happy path', () => {
    it('loads successfully and healthCheck returns ok=true', async () => {
      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);

      const health = await plugin.healthCheck();
      expect(health.ok).toBe(true);
    });
  });

  describe('Database guard', () => {
    it('throws "CalendarPlugin requires" when ctx.db is null', async () => {
      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext({ dbNull: true });

      await expect(plugin.onLoad(ctx)).rejects.toThrow(
        /CalendarPlugin requires/
      );
      // Plugin state must not be partially populated.
      expect(plugin.connector).toBeNull();
      expect(plugin.scheduler).toBeNull();
      expect(plugin.syncService).toBeNull();
    });
  });

  describe('Rollback on connector failure', () => {
    it('rolls back when CalendarAutoSyncScheduler.start() throws', async () => {
      mocks.schedulerImpl = () => ({
        start: vi.fn().mockRejectedValue(new Error('scheduler start failed')),
        stop: vi.fn(),
        isRunning: vi.fn().mockReturnValue(false),
        onSettingChanged: vi.fn(),
      });

      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await expect(plugin.onLoad(ctx)).rejects.toThrow(
        'scheduler start failed'
      );

      // Rollback clears state; no channels survived registration phase.
      expect(plugin.connector).toBeNull();
      expect(plugin.scheduler).toBeNull();
      expect(plugin.syncService).toBeNull();
    });
  });

  describe('healthCheck before load', () => {
    it('returns ok=false when called before onLoad', async () => {
      const plugin = new CalendarPlugin();
      const health = await plugin.healthCheck();
      expect(health.ok).toBe(false);
    });
  });

  describe('onUnload', () => {
    it('stops the scheduler when unloaded', async () => {
      const stopFn = vi.fn();
      mocks.schedulerImpl = () => ({
        start: vi.fn().mockResolvedValue(undefined),
        stop: stopFn,
        isRunning: vi.fn().mockReturnValue(true),
        onSettingChanged: vi.fn(),
      });

      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);
      await plugin.onUnload();

      expect(stopFn).toHaveBeenCalledTimes(1);
      expect(plugin.scheduler).toBeNull();
    });
  });

  describe('handler services adapter', () => {
    it('hands the handlers the host graph-change port, never a kg:change sender (AD-8)', async () => {
      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);

      const services = vi.mocked(registerCalendarHandlers).mock.calls[0][1];
      expect(services.graphChangePort).toBe(ctx.graphChangePort);
      expect(services).not.toHaveProperty('broadcastKgChange');
    });
  });

  describe('scheduler sync pass announcement (AD-28)', () => {
    async function loadCapturingTrigger() {
      let trigger: { syncAll(): Promise<{ synced: number; errors: number }> };
      mocks.schedulerImpl = (opts: { syncTrigger: typeof trigger }) => {
        trigger = opts.syncTrigger;
        return {
          start: vi.fn().mockResolvedValue(undefined),
          stop: vi.fn(),
          isRunning: vi.fn().mockReturnValue(false),
          enable: vi.fn().mockResolvedValue(undefined),
          disable: vi.fn(),
        };
      };
      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();
      await plugin.onLoad(ctx);
      return { plugin, ctx, trigger: trigger! };
    }

    it('announces contacts once through ctx.graphChangePort after a pass that synced events', async () => {
      const { plugin, ctx, trigger } = await loadCapturingTrigger();
      (plugin as any)._coordinator = {
        syncAllConnected: vi.fn(async () => ({ synced: 2, errors: 0 })),
      };

      await expect(trigger.syncAll()).resolves.toEqual({
        synced: 2,
        errors: 0,
      });

      expect((ctx.graphChangePort as any).changes).toEqual([
        {
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: ['calendar-sync'],
        },
      ]);
      expect(ctx.electron.sendToRenderer).not.toHaveBeenCalled();
    });

    it('announces nothing when the pass synced nothing', async () => {
      const { plugin, ctx, trigger } = await loadCapturingTrigger();
      (plugin as any)._coordinator = {
        syncAllConnected: vi.fn(async () => ({ synced: 0, errors: 0 })),
      };

      await trigger.syncAll();

      expect((ctx.graphChangePort as any).changes).toEqual([]);
    });
  });

  describe('interaction store wiring (Story 55.4)', () => {
    it('injects a real ContactInteractionRepository built from ctx.db into the sync service deps', async () => {
      // A regression here silently kills calendar interaction recording (the
      // sync service treats a missing interactionRepo as "not wired" and
      // degrades without erroring), so the constructed dep is pinned.
      const { ContactInteractionRepository } =
        await import('../../../../src/repositories/ContactInteractionRepository');
      const syncServiceArgs: unknown[][] = [];
      mocks.syncServiceImpl = (...args: unknown[]) => {
        syncServiceArgs.push(args);
        return {
          syncCalendar: vi.fn(),
        };
      };

      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);

      expect(syncServiceArgs).toHaveLength(1);
      const deps = syncServiceArgs[0][0] as {
        interactionRepo?: unknown;
      };
      expect(deps.interactionRepo).toBeInstanceOf(ContactInteractionRepository);
    });
  });

  describe('Gmail consent gate on the Google token provider', () => {
    it('refuses getValidAccessToken after Gmail consent withdrawal without reading the keychain', async () => {
      let capturedOauth: {
        getValidAccessToken: (id: string) => Promise<{
          success: boolean;
          error?: string;
          code?: string;
        }>;
      } | null = null;
      mocks.connectorImpl = (...args: unknown[]) => {
        capturedOauth = (args[0] as { oauthService: typeof capturedOauth })
          .oauthService;
        return {
          providerId: 'google' as const,
          listCalendars: vi.fn(),
          pullEvents: vi.fn(),
          testConnection: vi.fn(),
        };
      };

      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();
      (
        ctx.consentService.getConsent as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { granted: false, revoked_at: '2026-09-26T00:00:00Z' },
      });
      (
        ctx.settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: true, data: true });

      await plugin.onLoad(ctx);

      expect(capturedOauth).not.toBeNull();
      const result = await capturedOauth!.getValidAccessToken('integration-1');
      expect(result.success).toBe(false);
      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
      expect(ctx.secureStorage.getPassword).not.toHaveBeenCalled();
    });
  });

  describe('IPC channel registration', () => {
    it('captures exactly the 6 calendar:* channels registered during onLoad', async () => {
      const plugin = new CalendarPlugin();
      const ctx = createMockElectronContext();

      await plugin.onLoad(ctx);
      await plugin.onUnload();

      // Each captured channel must be unregistered on unload — proves
      // CalendarPlugin diffed the before/after channel sets correctly.
      for (const channel of CALENDAR_CHANNELS) {
        expect(ctx.ipcFactory.unregister).toHaveBeenCalledWith(channel);
      }
      expect(ctx.ipcFactory.unregister).toHaveBeenCalledTimes(
        CALENDAR_CHANNELS.length
      );
    });
  });
});
