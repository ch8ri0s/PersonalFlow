// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Unit tests for `registerLinkedInTabHandlers` — Story 44.2 Task 7.3.
 *
 * Drives the registered handlers directly via the captured factory, with
 * the underlying service + entity-service + hydration-service stubbed.
 * Asserts the attach handler's three resolution branches and the
 * navigate-search channel's behavior.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { BrowserWindow } from 'electron';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  registerLinkedInTabHandlers,
  type LinkedInTabHandlerServices,
} from '../../../../src/electron/handlers/migrated/linkedinTabHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { schemas } from '../../../../src/electron/validation/schemas';
import { logger } from '../../../../src/utils/logger';
import type { LinkedInTabBrowserService } from '../../../../src/electron/services/linkedinTabBrowserService';
import { LINKEDIN_TAB_KEY_FORWARDED_EVENT } from '../../../../src/shared/linkedinTabKeyForwarding';

interface RegisteredHandler {
  channel: string;
  handler: (params: unknown) => Promise<unknown>;
  rateLimit?: unknown;
}

// The helpers absorb the structural mock → nominal type cast (one place
// each) so the registerLinkedInTabHandlers call sites stay clean and
// Sonar S4325 doesn't fire on every test (was 11 findings).
function makeFactory(): {
  factory: IPCHandlerFactory;
  handlers: Map<string, RegisteredHandler>;
} {
  const handlers = new Map<string, RegisteredHandler>();
  const fakeFactory = {
    register: vi.fn().mockImplementation((cfg: RegisteredHandler) => {
      handlers.set(cfg.channel, cfg);
    }),
  };
  return { factory: fakeFactory as unknown as IPCHandlerFactory, handlers };
}

function makeService(opts?: {
  isSignedIn?: boolean;
  currentUrl?: string;
}): LinkedInTabBrowserService {
  return {
    attach: vi.fn().mockResolvedValue(undefined),
    detach: vi.fn(),
    destroy: vi.fn(),
    navigate: vi.fn().mockResolvedValue(undefined),
    navigateToContactProfile: vi.fn().mockResolvedValue(undefined),
    isSignedIn: vi.fn().mockResolvedValue(opts?.isSignedIn ?? true),
    signOut: vi.fn().mockResolvedValue(undefined),
    getCurrentUrl: vi
      .fn()
      .mockReturnValue(opts?.currentUrl ?? 'https://www.linkedin.com/feed/'),
    setBounds: vi.fn(),
    focus: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  } as unknown as LinkedInTabBrowserService;
}

function makeMainWindow(): BrowserWindow {
  return {
    isDestroyed: vi.fn().mockReturnValue(false),
    webContents: { send: vi.fn() },
  } as unknown as BrowserWindow;
}

function makeEntityService(
  entity: { id: string; properties: Record<string, unknown> } | null
) {
  return {
    getEntity: vi.fn(async (id: string) => {
      if (!entity || entity.id !== id) {
        return { success: true, data: null };
      }
      return { success: true, data: entity };
    }),
  };
}

function makeHydrationService(company?: {
  id: string;
  name: string;
  is_current: boolean;
}) {
  return {
    getContactRelations: vi.fn(async (ids: string[]) => {
      const map = new Map();
      for (const id of ids) {
        map.set(id, {
          emails: [],
          phones: [],
          meeting_ids: [],
          ...(company ? { company } : {}),
        });
      }
      return { success: true, data: map };
    }),
  };
}

const ATTACH_PARAMS = {
  contactId: 'c-1',
  bounds: { x: 0, y: 0, width: 800, height: 600 },
};

describe('registerLinkedInTabHandlers — attach branches', () => {
  let factory: ReturnType<typeof makeFactory>['factory'];
  let handlers: Map<string, RegisteredHandler>;

  beforeEach(() => {
    const f = makeFactory();
    factory = f.factory;
    handlers = f.handlers;
  });

  it('branch (a): stored linkedin_url → service.navigateToContactProfile called with that URL', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService({
        id: 'c-1',
        properties: {
          linkedin_url: 'https://www.linkedin.com/in/jane',
          first_name: 'Jane',
          last_name: 'Doe',
        },
      }),
      contactHydrationService: makeHydrationService(),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:attach')!
      .handler(ATTACH_PARAMS);

    expect(result).toMatchObject({ success: true });
    expect(service.navigateToContactProfile).toHaveBeenCalledTimes(1);
    expect(service.navigateToContactProfile).toHaveBeenCalledWith({
      linkedinUrl: 'https://www.linkedin.com/in/jane',
    });
  });

  it('branch (b): no URL but current company → navigateToContactProfile called with name + company query', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService({
        id: 'c-1',
        properties: { first_name: 'Jane', last_name: 'Doe' },
      }),
      contactHydrationService: makeHydrationService({
        id: 'co-1',
        name: 'Acme Corp',
        is_current: true,
      }),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    await handlers.get('kg:linkedin-tab:attach')!.handler(ATTACH_PARAMS);

    expect(service.navigateToContactProfile).toHaveBeenCalledWith({
      searchQuery: 'Jane Doe Acme Corp',
    });
  });

  it('branch (c): no URL and no company → navigateToContactProfile called with name-only query', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService({
        id: 'c-1',
        properties: { first_name: 'Jane', last_name: 'Doe' },
      }),
      contactHydrationService: makeHydrationService(),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    await handlers.get('kg:linkedin-tab:attach')!.handler(ATTACH_PARAMS);

    expect(service.navigateToContactProfile).toHaveBeenCalledWith({
      searchQuery: 'Jane Doe',
    });
  });

  it('contact deleted → returns success:false with LINKEDIN_TAB_CONTACT_NOT_FOUND', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService(null),
      contactHydrationService: makeHydrationService(),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:attach')!
      .handler(ATTACH_PARAMS);

    expect(result).toEqual({
      success: false,
      error: 'LINKEDIN_TAB_CONTACT_NOT_FOUND',
    });
    expect(service.navigateToContactProfile).not.toHaveBeenCalled();
  });

  it('not signed in → no navigation, returns isSignedIn:false', async () => {
    const service = makeService({ isSignedIn: false, currentUrl: '' });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService({
        id: 'c-1',
        properties: {
          linkedin_url: 'https://www.linkedin.com/in/jane',
        },
      }),
      contactHydrationService: makeHydrationService(),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:attach')!
      .handler(ATTACH_PARAMS);

    expect(result).toMatchObject({ success: true });
    expect(service.navigateToContactProfile).not.toHaveBeenCalled();
  });
});

describe('registerLinkedInTabHandlers — navigate-search', () => {
  let factory: ReturnType<typeof makeFactory>['factory'];
  let handlers: Map<string, RegisteredHandler>;

  beforeEach(() => {
    const f = makeFactory();
    factory = f.factory;
    handlers = f.handlers;
  });

  it('builds a search query and navigates even when a URL is stored (forceSearch)', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService({
        id: 'c-1',
        properties: {
          linkedin_url: 'https://www.linkedin.com/in/jane',
          first_name: 'Jane',
          last_name: 'Doe',
        },
      }),
      contactHydrationService: makeHydrationService({
        id: 'co-1',
        name: 'Acme Corp',
        is_current: true,
      }),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:navigate-search')!
      .handler({ contactId: 'c-1' });

    expect(result).toMatchObject({ success: true });
    expect(service.navigateToContactProfile).toHaveBeenCalledWith({
      searchQuery: 'Jane Doe Acme Corp',
    });
  });

  it('returns LINKEDIN_TAB_CONTACT_NOT_FOUND when the contact is missing', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: makeEntityService(null),
      contactHydrationService: makeHydrationService(),
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:navigate-search')!
      .handler({ contactId: 'c-1' });

    expect(result).toEqual({
      success: false,
      error: 'LINKEDIN_TAB_CONTACT_NOT_FOUND',
    });
  });

  it('rejects when no entity service is wired', async () => {
    const service = makeService({ isSignedIn: true });
    const services: LinkedInTabHandlerServices = {
      kgEntityService: null,
      contactHydrationService: null,
    };

    registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);

    const result = await handlers
      .get('kg:linkedin-tab:navigate-search')!
      .handler({ contactId: 'c-1' });
    expect(result).toMatchObject({ success: false });
  });
});

function makeServiceWithBlob(
  blob: string | null,
  url = 'https://www.linkedin.com/in/jane'
): LinkedInTabBrowserService {
  return {
    ...makeService({ currentUrl: url }),
    readProfileContentBlob: vi.fn().mockResolvedValue(blob),
  } as unknown as LinkedInTabBrowserService;
}

function registerEnrich(
  service: LinkedInTabBrowserService,
  intelligence: unknown
): RegisteredHandler {
  const { factory, handlers } = makeFactory();
  const services = {
    kgEntityService: makeEntityService(null),
    contactHydrationService: makeHydrationService(),
    kgEntityWriteService: null,
    kgRelationshipService: null,
    observationRepository: null,
    transactionManager: null,
    kgIntelligenceService: intelligence,
  } as unknown as LinkedInTabHandlerServices;
  registerLinkedInTabHandlers(factory, service, makeMainWindow(), services);
  const handler = handlers.get('kg:linkedin-tab:enrich');
  if (!handler) throw new Error('enrich handler was not registered');
  return handler;
}

describe('registerLinkedInTabHandlers — enrich (P3)', () => {
  it('returns the rich profile + provider from the intelligence service', async () => {
    const enrichLinkedInProfile = vi.fn().mockResolvedValue({
      success: true,
      data: { first_name: 'Jane', experiences: [] },
      provider: 'ollama',
    });
    const handler = registerEnrich(
      makeServiceWithBlob('Jane Doe — Engineer at Acme'),
      { enrichLinkedInProfile }
    );
    const result = await handler.handler({ contactId: 'c-1' });
    expect(result.success).toBe(true);
    expect(result.data.profile.first_name).toBe('Jane');
    expect(result.data.provider).toBe('ollama');
    expect(enrichLinkedInProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        visibleText: expect.stringContaining('Jane Doe'),
      })
    );
  });

  it('returns SELECTOR_FAILURE when the page yields no content blob', async () => {
    const enrichLinkedInProfile = vi.fn();
    const handler = registerEnrich(makeServiceWithBlob(null), {
      enrichLinkedInProfile,
    });
    const result = await handler.handler({ contactId: 'c-1' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('LINKEDIN_TAB_SELECTOR_FAILURE');
    expect(enrichLinkedInProfile).not.toHaveBeenCalled();
  });

  it('returns SERVICE_UNAVAILABLE when intelligence service is null', async () => {
    const handler = registerEnrich(makeServiceWithBlob('text'), null);
    const result = await handler.handler({ contactId: 'c-1' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('LINKEDIN_TAB_SERVICE_UNAVAILABLE');
  });

  it('maps an enricher failure to ENRICH_FAILED (no throw)', async () => {
    const enrichLinkedInProfile = vi.fn().mockResolvedValue({
      success: false,
      error: 'provider_unavailable',
      provider: null,
    });
    const handler = registerEnrich(makeServiceWithBlob('text'), {
      enrichLinkedInProfile,
    });
    const result = await handler.handler({ contactId: 'c-1' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('LINKEDIN_TAB_ENRICH_FAILED');
  });
});

describe('registerLinkedInTabHandlers — keyboard focus (Story 87.12)', () => {
  const services = {
    kgEntityService: null,
    contactHydrationService: null,
    kgEntityWriteService: null,
    kgRelationshipService: null,
    observationRepository: null,
    transactionManager: null,
    kgIntelligenceService: null,
  } as unknown as LinkedInTabHandlerServices;

  function register(service = makeService(), win = makeMainWindow()) {
    const { factory, handlers } = makeFactory();
    registerLinkedInTabHandlers(factory, service, win, services);
    return { handlers, service, win };
  }

  it('kg:linkedin-tab:focus focuses the view and returns success', async () => {
    const { handlers, service } = register();
    const focus = handlers.get('kg:linkedin-tab:focus');
    expect(focus?.rateLimit).toEqual({ maxRequests: 60, windowMs: 60_000 });
    const result = await focus!.handler({});
    expect(result).toEqual({ success: true, data: null });
    expect(service.focus).toHaveBeenCalledTimes(1);
  });

  it('kg:linkedin-tab:focus returns NOT_ATTACHED when no view is attached', async () => {
    const service = makeService();
    (service.focus as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('NOT_ATTACHED');
    });
    const { handlers } = register(service);
    const result = await handlers.get('kg:linkedin-tab:focus')!.handler({});
    expect(result).toEqual({ success: false, error: 'NOT_ATTACHED' });
  });

  it.each([new Error('boom'), new Error(''), 'not-an-error'])(
    'kg:linkedin-tab:focus maps an unexpected failure (%o) to LINKEDIN_TAB_FOCUS_FAILED',
    async (thrown) => {
      const service = makeService();
      (service.focus as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw thrown;
      });
      const { handlers } = register(service);
      const result = await handlers.get('kg:linkedin-tab:focus')!.handler({});
      expect(result).toEqual({
        success: false,
        error: 'LINKEDIN_TAB_FOCUS_FAILED',
      });
      expect(logger.error).toHaveBeenCalledWith(
        'kg:linkedin-tab:focus failed',
        thrown
      );
    }
  );

  it('kg:linkedin-tab:focus has a strict empty schema', () => {
    expect(schemas.linkedInTab.focus.safeParse({}).success).toBe(true);
    expect(schemas.linkedInTab.focus.safeParse({ extra: 1 }).success).toBe(
      false
    );
  });

  function keyForwardedListener(service: LinkedInTabBrowserService) {
    const call = (service.on as ReturnType<typeof vi.fn>).mock.calls.find(
      ([event]) => event === 'key-forwarded'
    );
    if (!call) throw new Error('key-forwarded listener not registered');
    return call[1] as (payload: { key: string }) => void;
  }

  it('forwards key-forwarded to the renderer as linkedin-tab:key-forwarded', () => {
    const { service, win } = register();
    keyForwardedListener(service)({ key: 'cmd-k' });
    expect(win.webContents.send).toHaveBeenCalledWith(
      LINKEDIN_TAB_KEY_FORWARDED_EVENT,
      { key: 'cmd-k' }
    );
  });

  it('does not send to a destroyed window', () => {
    const win = makeMainWindow();
    (win.isDestroyed as ReturnType<typeof vi.fn>).mockReturnValue(true);
    const { service } = register(makeService(), win);
    keyForwardedListener(service)({ key: 'escape' });
    expect(win.webContents.send).not.toHaveBeenCalled();
  });

  it('swallows a send failure', () => {
    const win = makeMainWindow();
    (win.webContents.send as ReturnType<typeof vi.fn>).mockImplementation(
      () => {
        throw new Error('gone');
      }
    );
    const { service } = register(makeService(), win);
    expect(() =>
      keyForwardedListener(service)({ key: 'escape' })
    ).not.toThrow();
  });
});
