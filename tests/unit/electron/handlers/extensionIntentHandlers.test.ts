// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:extension-intent` handler — Epic 64.
 *
 * The handler is the boundary the broker's payloads land on, so the coverage
 * here is about validation and delegation, not KG semantics (those live in
 * ExtensionIntentService's own suite).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerExtensionIntentHandlers,
  executeExtensionIntent,
  resetExtensionIntentService,
  getExtensionIntentService,
  EXTENSION_INTENT_CHANNEL,
} from '../../../../src/electron/handlers/migrated/kg-extension-intent';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const CONTACT_ID = '11111111-1111-4111-8111-111111111111';

function makeServices() {
  return {
    kgEntityService: {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: CONTACT_ID, name: 'Ada Lovelace', properties: {} },
      }),
      getEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: CONTACT_ID } }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 100, offset: 0 },
      }),
    },
    kgSearchService: {
      search: vi.fn().mockResolvedValue({ success: true, data: [] }),
    },
    observationRepository: { create: vi.fn() },
  };
}

describe('registerExtensionIntentHandlers', () => {
  let registered: Map<string, any>;
  let mockFactory: IPCHandlerFactory;

  beforeEach(() => {
    resetExtensionIntentService();
    registered = new Map();
    mockFactory = {
      register: vi.fn().mockImplementation((config) => {
        registered.set(config.channel, config);
      }),
    } as any;
  });

  it('registers exactly one channel', () => {
    registerExtensionIntentHandlers(mockFactory, makeServices());

    expect(mockFactory.register).toHaveBeenCalledTimes(1);
    expect(registered.has(EXTENSION_INTENT_CHANNEL)).toBe(true);
  });

  it('registers the flat channel name the broker calls', () => {
    registerExtensionIntentHandlers(mockFactory, makeServices());

    expect(EXTENSION_INTENT_CHANNEL).toBe('kg:extension-intent');
  });

  it('attaches a Zod schema and a rate limit to the channel', () => {
    registerExtensionIntentHandlers(mockFactory, makeServices());
    const config = registered.get(EXTENSION_INTENT_CHANNEL);

    expect(config.schema).toBeDefined();
    expect(config.schema.safeParse({ intent_type: 'ping' }).success).toBe(true);
    expect(config.schema.safeParse({ intent_type: 'nope' }).success).toBe(false);
    expect(config.rateLimit).toEqual({ maxRequests: 120, windowMs: 60_000 });
  });

  it('routes an invoked intent through to the service layer', async () => {
    const services = makeServices();
    registerExtensionIntentHandlers(mockFactory, services);
    const config = registered.get(EXTENSION_INTENT_CHANNEL);

    const result = await config.handler(
      {
        intent_type: 'add_contact',
        payload: { source: 'url', url: 'https://www.linkedin.com/in/ada' },
      },
      {} as any,
      {} as any
    );

    expect(result.success).toBe(true);
    expect(services.kgEntityService.createEntity).toHaveBeenCalledWith({
      type: 'Contact',
      data: expect.objectContaining({
        linkedin_url: 'https://www.linkedin.com/in/ada',
        full_name: 'ada',
      }),
      source: 'macos_extension',
    });
  });
});

describe('executeExtensionIntent', () => {
  let services: ReturnType<typeof makeServices>;

  beforeEach(() => {
    resetExtensionIntentService();
    services = makeServices();
  });

  it('rejects a payload that is not an intent envelope', async () => {
    const result = await executeExtensionIntent(services, { nonsense: true });

    expect(result.success).toBe(false);
    expect(result.code).toBe('INVALID_INTENT');
  });

  it('rejects an unknown intent type before reaching the service', async () => {
    const result = await executeExtensionIntent(services, {
      intent_type: 'drop_database',
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('INVALID_INTENT');
    expect(services.kgEntityService.createEntity).not.toHaveBeenCalled();
  });

  it('rejects add_contact without the field its source names', async () => {
    const result = await executeExtensionIntent(services, {
      intent_type: 'add_contact',
      payload: { source: 'url' },
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('INVALID_PARAMS');
    expect(services.kgEntityService.createEntity).not.toHaveBeenCalled();
  });

  it('rejects log_interaction with a non-uuid contact id', async () => {
    const result = await executeExtensionIntent(services, {
      intent_type: 'log_interaction',
      payload: { contact_id: 'not-a-uuid', date: '2026-08-17T09:00:00Z' },
    });

    expect(result.code).toBe('INVALID_PARAMS');
    expect(services.observationRepository.create).not.toHaveBeenCalled();
  });

  it('rejects a search query over the contract maximum at the boundary', async () => {
    const result = await executeExtensionIntent(services, {
      intent_type: 'search_network',
      payload: { query: 'x'.repeat(257) },
    });

    expect(result.code).toBe('INVALID_PARAMS');
    expect(services.kgSearchService.search).not.toHaveBeenCalled();
  });

  it('accepts ping with no payload at all', async () => {
    const result = await executeExtensionIntent(services, {
      intent_type: 'ping',
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ status: 'pong' });
  });

  it('forwards the source_app through to the recorded observation', async () => {
    await executeExtensionIntent(services, {
      intent_type: 'log_interaction',
      payload: { contact_id: CONTACT_ID, date: '2026-08-17T09:00:00Z' },
      source_app: 'com.apple.shortcuts',
    });

    expect(
      services.observationRepository.create.mock.calls[0][0].properties.source_app
    ).toBe('com.apple.shortcuts');
  });

  it('turns a service exception into an INTERNAL_ERROR result, not a throw', async () => {
    services.kgEntityService.queryEntities.mockRejectedValue(
      new Error('sqlite exploded')
    );

    const result = await executeExtensionIntent(services, {
      intent_type: 'get_contacts',
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('INTERNAL_ERROR');
    expect(result.error).toBe('sqlite exploded');
  });

  it('rebuilds the memoized service when a collaborator arrives after boot', () => {
    const booting = getExtensionIntentService({
      kgEntityService: null,
      kgSearchService: null,
      observationRepository: null,
    });
    const ready = getExtensionIntentService(services);

    expect(ready).not.toBe(booting);
    // Same collaborators ⇒ same instance, so the common path is not rebuilt
    // on every intent.
    expect(getExtensionIntentService(services)).toBe(ready);
  });
});
