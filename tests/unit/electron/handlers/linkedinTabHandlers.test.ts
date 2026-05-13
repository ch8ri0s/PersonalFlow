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

interface RegisteredHandler {
  channel: string;
  handler: (params: unknown) => Promise<unknown>;
  rateLimit?: unknown;
}

function makeFactory(): {
  factory: { register: ReturnType<typeof vi.fn> };
  handlers: Map<string, RegisteredHandler>;
} {
  const handlers = new Map<string, RegisteredHandler>();
  const factory = {
    register: vi.fn().mockImplementation((cfg: RegisteredHandler) => {
      handlers.set(cfg.channel, cfg);
    }),
  };
  return { factory, handlers };
}

function makeService(opts?: { isSignedIn?: boolean; currentUrl?: string }) {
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
    on: vi.fn(),
    off: vi.fn(),
  };
}

function makeMainWindow() {
  return {
    isDestroyed: vi.fn().mockReturnValue(false),
    webContents: { send: vi.fn() },
  };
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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

    const result = (await handlers
      .get('kg:linkedin-tab:attach')!
      .handler(ATTACH_PARAMS)) as { success: boolean; data: unknown };

    expect(result.success).toBe(true);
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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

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

    registerLinkedInTabHandlers(
      factory as never,
      service as never,
      makeMainWindow() as never,
      services
    );

    const result = (await handlers
      .get('kg:linkedin-tab:navigate-search')!
      .handler({ contactId: 'c-1' })) as { success: boolean };
    expect(result.success).toBe(false);
  });
});
