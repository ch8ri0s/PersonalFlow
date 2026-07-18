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

import { LinkedInPlugin } from '../../../../src/plugins/linkedin/index';
import {
  getLinkedinApiToken,
  resetLinkedinApiToken,
} from '../../../../src/plugins/linkedin/server/linkedinApiServer';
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
