// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInPlugin lifecycle tests.
 *
 * Focused on the auth-token lifecycle gap: onUnload previously left the
 * session token minted by src/plugins/linkedin/server/linkedinApiServer.ts
 * valid, so disable → re-enable (or a stale extension) could keep using
 * credentials issued before unload. onUnload must now invalidate the token.
 *
 * Mirrors the mocking pattern in tests/unit/plugins/gmail/index.test.ts —
 * heavy plugin-internal collaborators are replaced with lightweight mock
 * classes, but linkedinApiServer is only partially mocked so the real
 * getLinkedinApiToken/resetLinkedinApiToken continue to operate on the
 * actual module-level sessionToken.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  return {
    linkedInServiceImpl: null as any,
    connectorImpl: null as any,
    registerHandlersImpl: null as any,
  };
});

vi.mock('../../../../src/plugins/linkedin/services/LinkedInService', () => ({
  LinkedInService: class {
    constructor(...args: unknown[]) {
      if (mocks.linkedInServiceImpl) {
        return mocks.linkedInServiceImpl(...args);
      }
      return {
        initialize: vi.fn().mockResolvedValue(undefined),
        isConnected: vi.fn().mockResolvedValue(false),
      };
    }
  },
}));

vi.mock('../../../../src/plugins/linkedin/LinkedInConnector', () => ({
  LinkedInConnector: class {
    metadata = { name: 'linkedin', displayName: 'LinkedIn' };
    constructor(...args: unknown[]) {
      if (mocks.connectorImpl) {
        return mocks.connectorImpl(...args);
      }
    }
  },
}));

vi.mock('../../../../src/plugins/linkedin/handlers/linkedinHandlers', () => ({
  registerLinkedInHandlers: vi.fn((...args: unknown[]) => {
    if (mocks.registerHandlersImpl) {
      return mocks.registerHandlersImpl(...args);
    }
    return ['linkedin:getStatus', 'linkedin:startOAuth'];
  }),
}));

// Partial mock: keep the real getLinkedinApiToken/resetLinkedinApiToken so we
// can assert onUnload actually rotates the module-level sessionToken; only
// routeLinkedinApi is replaced since it isn't exercised by these tests.
vi.mock(
  '../../../../src/plugins/linkedin/server/linkedinApiServer',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../src/plugins/linkedin/server/linkedinApiServer')
      >();
    return {
      ...actual,
      routeLinkedinApi: vi.fn(),
    };
  }
);

import {
  LinkedInPlugin,
  LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY,
  LINKEDIN_EXTENSION_APPROVAL_REQUIRED_EVENT,
} from '../../../../src/plugins/linkedin/index';
import {
  getLinkedinApiToken,
  resetLinkedinApiToken,
  routeLinkedinApi,
} from '../../../../src/plugins/linkedin/server/linkedinApiServer';
import type { LinkedinApiHandlers } from '../../../../src/plugins/linkedin/server/linkedinApiServer';
import type { PluginContext } from '../../../../src/plugins/core/types';

function createMockElectronContext(
  overrides: Partial<PluginContext> = {}
): PluginContext {
  const ipcFactory = {
    register: vi.fn(),
    unregister: vi.fn(),
  };
  const connectorRegistry = {
    register: vi.fn(),
    unregister: vi.fn(),
  };
  const httpServer = {
    registerRoutes: vi.fn(),
    unregisterRoutes: vi.fn(),
    getPort: vi.fn(() => 8080),
  };
  const oauth = {
    registerLinkedinImportHandler: vi.fn(),
    clearLinkedinImportHandler: vi.fn(),
  };
  return {
    // Story 59.4: LinkedInDmaService.getDmaStatus() and
    // LinkedInDmaSnapshotScheduler.start() are now exercised during onLoad
    // (the scheduler self-gates on `status.connected`, which requires a
    // working queryEntities mock rather than an empty `{}`).
    entityService: {
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
    } as any,
    relationshipService: {} as any,
    searchService: {} as any,
    transactionManager: {} as any,
    settings: { get: vi.fn(), set: vi.fn() } as any,
    ipcFactory: ipcFactory as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: null }),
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
    oauth: oauth as any,
    httpServer: httpServer as any,
    electron: { sendToRenderer: vi.fn() } as any,
    secureConfig: {} as any,
    ...overrides,
  };
}

describe('LinkedInPlugin lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.linkedInServiceImpl = null;
    mocks.connectorImpl = null;
    mocks.registerHandlersImpl = null;
  });

  it('loads successfully and registers routes, IPC channels, and connector', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);

    expect(ctx.httpServer.registerRoutes).toHaveBeenCalledWith(
      '/api/linkedin/',
      expect.any(Function)
    );
    // Story 59.1: the extension connector AND the independent DMA
    // connector are both registered on load.
    expect(ctx.connectorRegistry.register).toHaveBeenCalledTimes(2);
    expect(ctx.oauth.registerLinkedinImportHandler).toHaveBeenCalledTimes(1);
  });

  it('invalidates the session auth token on unload', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);

    const tokenBeforeUnload = getLinkedinApiToken();

    await plugin.onUnload();

    const tokenAfterUnload = getLinkedinApiToken();
    expect(tokenAfterUnload).not.toBe(tokenBeforeUnload);
  });

  it('unregisters routes, IPC channels, deep-link handler, and connector on unload', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);
    await plugin.onUnload();

    expect(ctx.httpServer.unregisterRoutes).toHaveBeenCalledWith(
      '/api/linkedin/'
    );
    expect(ctx.ipcFactory.unregister).toHaveBeenCalledWith(
      'linkedin:getStatus'
    );
    expect(ctx.ipcFactory.unregister).toHaveBeenCalledWith(
      'linkedin:startOAuth'
    );
    expect(ctx.oauth.clearLinkedinImportHandler).toHaveBeenCalledTimes(1);
    expect(ctx.connectorRegistry.unregister).toHaveBeenCalledWith('linkedin');
    // Story 59.1: the independent DMA connector is unregistered too.
    expect(ctx.connectorRegistry.unregister).toHaveBeenCalledWith(
      'linkedin_dma'
    );
  });

  it('disable-then-re-enable does not resurrect the pre-unload token', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);
    const originalToken = getLinkedinApiToken();

    await plugin.onUnload();
    const rotatedToken = getLinkedinApiToken();
    expect(rotatedToken).not.toBe(originalToken);

    // Re-enable: onLoad itself doesn't mint a new token (that's a module-level
    // concern), but the rotated token from unload must remain in effect —
    // a client still holding `originalToken` must not be able to use it.
    await plugin.onLoad(ctx);
    expect(getLinkedinApiToken()).toBe(rotatedToken);
    expect(getLinkedinApiToken()).not.toBe(originalToken);

    // Cleanup: leave the shared module-level token in a known state for
    // any other suite relying on resetLinkedinApiToken/getLinkedinApiToken.
    resetLinkedinApiToken();
  });
});

describe('LinkedInPlugin — extension trust-on-first-use wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.linkedInServiceImpl = null;
    mocks.connectorImpl = null;
    mocks.registerHandlersImpl = null;
  });

  /**
   * The pinning deps are built inside the route closure the plugin hands to
   * httpServer.registerRoutes, so we invoke that closure once (routeLinkedinApi
   * is mocked in this file) and read the handlers object it forwarded.
   */
  /**
   * Scope the stub to the pin key only — onLoad also reads DMA settings
   * through the same getSetting mock, and a blanket override would feed them
   * a value they never expect (or an unhandled rejection).
   */
  function stubPinSetting(
    ctx: PluginContext,
    outcome: { data: unknown } | { reject: Error }
  ): void {
    (ctx.settingsService.getSetting as any).mockImplementation(
      (key: string) => {
        if (key !== LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY) {
          return Promise.resolve({ success: true, data: null });
        }
        return 'reject' in outcome
          ? Promise.reject(outcome.reject)
          : Promise.resolve({ success: true, data: outcome.data });
      }
    );
  }

  function getRegisteredHandlers(ctx: PluginContext): LinkedinApiHandlers {
    const registerRoutes = ctx.httpServer.registerRoutes as any;
    const routeCallback = registerRoutes.mock.calls[0][1];
    routeCallback({} as any, {} as any, {} as any);
    const routeMock = routeLinkedinApi as any;
    return routeMock.mock.calls[routeMock.mock.calls.length - 1][3];
  }

  it('seeds the approved-id list from settings on load', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    stubPinSetting(ctx, { data: ['pinnedExtA'] });

    await plugin.onLoad(ctx);

    expect(ctx.settingsService.getSetting).toHaveBeenCalledWith(
      LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY
    );
    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([
      'pinnedExtA',
    ]);
  });

  it('returns an empty list when nothing has been pinned yet', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);

    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([]);
  });

  it('ignores a corrupt setting value instead of throwing', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    stubPinSetting(ctx, { data: { not: 'an array' } });

    await plugin.onLoad(ctx);

    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([]);
  });

  it('drops non-string and blank entries from a persisted list', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    stubPinSetting(ctx, { data: ['  goodExt  ', '', 42, null, 'otherExt'] });

    await plugin.onLoad(ctx);

    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([
      'goodExt',
      'otherExt',
    ]);
  });

  it('loads with an empty list when the settings read rejects', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    stubPinSetting(ctx, { reject: new Error('settings unavailable') });

    await plugin.onLoad(ctx);

    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([]);
  });

  it('persists a newly pinned id and exposes it synchronously', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);
    const handlers = getRegisteredHandlers(ctx);
    handlers.recordApprovedExtensionId!('newExt');

    // Visible to the very next request, before the settings write resolves.
    expect(handlers.getApprovedExtensionIds!()).toEqual(['newExt']);
    expect(ctx.settingsService.setSetting).toHaveBeenCalledWith({
      key: LINKEDIN_EXTENSION_ALLOWED_IDS_SETTING_KEY,
      value: ['newExt'],
      category: 'integrations',
    });
  });

  it('does not rewrite settings when the id is already pinned', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    stubPinSetting(ctx, { data: ['pinnedExtA'] });

    await plugin.onLoad(ctx);
    const handlers = getRegisteredHandlers(ctx);
    handlers.recordApprovedExtensionId!('pinnedExtA');

    expect(ctx.settingsService.setSetting).not.toHaveBeenCalled();
    expect(handlers.getApprovedExtensionIds!()).toEqual(['pinnedExtA']);
  });

  it('survives a rejected settings write without throwing', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    (ctx.settingsService.setSetting as any).mockRejectedValue(
      new Error('disk full')
    );

    await plugin.onLoad(ctx);
    const handlers = getRegisteredHandlers(ctx);

    expect(() => handlers.recordApprovedExtensionId!('newExt')).not.toThrow();
    await Promise.resolve();
    expect(handlers.getApprovedExtensionIds!()).toEqual(['newExt']);
  });

  it('keeps the pin in memory when the settings write reports failure', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    (ctx.settingsService.setSetting as any).mockResolvedValue({
      success: false,
      error: 'write refused',
    });

    await plugin.onLoad(ctx);
    const handlers = getRegisteredHandlers(ctx);
    handlers.recordApprovedExtensionId!('newExt');
    await Promise.resolve();

    // The pin does not survive a restart, but for this session the first
    // extension still holds it — a second one is still refused.
    expect(handlers.getApprovedExtensionIds!()).toEqual(['newExt']);
  });

  it('emits the approval-required event with the rejected extension id', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);
    getRegisteredHandlers(ctx).onExtensionApprovalRequired!('rogueExt');

    expect(ctx.electron.sendToRenderer).toHaveBeenCalledWith(
      LINKEDIN_EXTENSION_APPROVAL_REQUIRED_EVENT,
      { extensionId: 'rogueExt' }
    );
  });

  it('does not throw when the renderer event send rejects', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();
    (ctx.electron.sendToRenderer as any).mockRejectedValue(
      new Error('no window')
    );

    await plugin.onLoad(ctx);
    const handlers = getRegisteredHandlers(ctx);

    expect(() =>
      handlers.onExtensionApprovalRequired!('rogueExt')
    ).not.toThrow();
    await Promise.resolve();
    expect(ctx.electron.sendToRenderer).toHaveBeenCalledWith(
      LINKEDIN_EXTENSION_APPROVAL_REQUIRED_EVENT,
      { extensionId: 'rogueExt' }
    );
  });

  it('drops the in-memory pin cache on unload and re-reads settings on reload', async () => {
    const plugin = new LinkedInPlugin();
    const ctx = createMockElectronContext();

    await plugin.onLoad(ctx);
    getRegisteredHandlers(ctx).recordApprovedExtensionId!('newExt');

    await plugin.onUnload();
    // Settings still say "nothing pinned" (the default mock), so a reload
    // must not resurrect the id that only ever lived in the cache.
    await plugin.onLoad(ctx);

    expect(getRegisteredHandlers(ctx).getApprovedExtensionIds!()).toEqual([]);

    resetLinkedinApiToken();
  });
});
