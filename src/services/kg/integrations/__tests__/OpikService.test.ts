// SPDX-License-Identifier: EUPL-1.2
/**
 * Characterization tests for OpikService.
 *
 * Pin the public method surface importers rely on (initialize, startTrace,
 * endTrace, startSpan, endSpan, trackLLMCall, trackVectorOperation,
 * trackSearchOperation, getMetrics, flush, revokeConsent, isEnabled), the
 * API payload/serialization shape sent over HTTP, and retry/edge-case
 * behaviour. All network (fetch) and persistence (SecureConfigService) is
 * mocked. Written GREEN against the monolith first, then re-run after the
 * extract-and-delegate split to prove behaviour is preserved.
 */

import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type MockInstance,
} from 'vitest';

const getOAuthCredentialMock = vi.fn();

// Mock SecureConfigService so initialize() reads credentials from us.
vi.mock('../../SecureConfigService', () => ({
  SecureConfigService: class {
    getOAuthCredential = getOAuthCredentialMock;
  },
}));

import { OpikService, type LLMCallConfig } from '../OpikService';

// Minimal EntityService double covering only the methods OpikService calls.
function makeEntityService(overrides: Record<string, unknown> = {}) {
  return {
    queryEntities: vi.fn().mockResolvedValue({
      success: true,
      data: { entities: [{ id: 'consent-1' }] },
    }),
    createEntity: vi.fn().mockResolvedValue({ success: true }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    ...overrides,
  };
}

/**
 * Settings double for the `privacy.opikEnabled` opt-in gate.
 * Opik only transmits once the user has explicitly turned it on.
 */
function makeSettingsService(optedIn = true) {
  return {
    getSetting: vi.fn().mockResolvedValue({ success: true, data: optedIn }),
  } as never;
}

function makeDb() {
  return {} as never;
}

function createService(
  entityOverrides: Record<string, any> = {},
  settingsService: any = makeSettingsService()
): {
  service: any;
  entityService: any;
} {
  const entityService = makeEntityService(entityOverrides);
  const service = new OpikService(
    entityService as never,
    settingsService,
    makeDb()
  );
  return { service, entityService };
}

function mockOpikCredentials() {
  getOAuthCredentialMock.mockImplementation(
    async (_service: string, key: string) =>
      key === 'api_key' ? 'test-api-key' : 'https://opik.example.com'
  );
}

async function createEnabledService(entityOverrides: Record<string, any> = {}) {
  mockOpikCredentials();
  const { service, entityService } = createService(entityOverrides);
  await service.initialize();
  return { service, entityService };
}

describe('OpikService (characterization)', () => {
  let fetchMock: MockInstance;

  beforeEach(() => {
    getOAuthCredentialMock.mockReset();
    fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor validation', () => {
    it('throws when entityService is missing', () => {
      expect(
        () =>
          new OpikService(undefined as never, makeSettingsService(), makeDb())
      ).toThrow('EntityService is required for OpikService');
    });

    it('throws when settingsService is missing', () => {
      expect(
        () =>
          new OpikService(
            makeEntityService() as never,
            undefined as never,
            makeDb()
          )
      ).toThrow('SettingsService is required for OpikService');
    });

    it('throws when db is missing', () => {
      expect(
        () =>
          new OpikService(
            makeEntityService() as never,
            makeSettingsService(),
            undefined as never
          )
      ).toThrow('IDatabaseAccess is required for OpikService');
    });

    it('is disabled before initialization', () => {
      const { service } = createService();
      expect(service.isEnabled()).toBe(false);
    });
  });

  describe('initialize', () => {
    it('enables when an api key is present and ensures consent exists', async () => {
      getOAuthCredentialMock.mockImplementation(
        async (_s: string, key: string) =>
          key === 'api_key' ? 'k' : 'https://opik.example.com'
      );
      const { service, entityService } = createService({
        // no existing consent -> should create one
        queryEntities: vi
          .fn()
          .mockResolvedValue({ success: true, data: { entities: [] } }),
      });
      await service.initialize();
      expect(service.isEnabled()).toBe(true);
      expect(entityService.createEntity).toHaveBeenCalledWith(
        'Consent',
        expect.objectContaining({ consent_type: 'opik_observability' })
      );
    });

    it('does not re-create consent when it already exists', async () => {
      const { service, entityService } = await createEnabledService();
      expect(service.isEnabled()).toBe(true);
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });

    it('stays disabled when no api key is found', async () => {
      getOAuthCredentialMock.mockResolvedValue(null);
      const { service } = createService();
      await service.initialize();
      expect(service.isEnabled()).toBe(false);
    });

    it('stays disabled when an api key exists but the user has not opted in', async () => {
      mockOpikCredentials();
      const { service, entityService } = createService(
        {},
        makeSettingsService(false)
      );
      await service.initialize();
      expect(service.isEnabled()).toBe(false);
      // No consent may be fabricated on the user's behalf.
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });

    it('fails closed when the opt-in setting cannot be read', async () => {
      mockOpikCredentials();
      const brokenSettings = {
        getSetting: vi.fn().mockRejectedValue(new Error('db down')),
      };
      const { service } = createService({}, brokenSettings);
      await service.initialize();
      expect(service.isEnabled()).toBe(false);
    });

    it('is idempotent (second call warns and returns)', async () => {
      const { service } = await createEnabledService();
      getOAuthCredentialMock.mockClear();
      await service.initialize();
      expect(getOAuthCredentialMock).not.toHaveBeenCalled();
    });
  });

  describe('startTrace / endTrace', () => {
    it('returns "disabled" when service disabled', async () => {
      getOAuthCredentialMock.mockResolvedValue(null);
      const { service } = createService();
      await service.initialize();
      expect(await service.startTrace('op', {})).toBe('disabled');
    });

    it('returns "no-consent" when consent is absent', async () => {
      const { service, entityService } = await createEnabledService();
      // After init, flip consent lookups to empty.
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });
      expect(await service.startTrace('op', { a: 1 })).toBe('no-consent');
    });

    it('returns a trace id and tracks it as active when consent present', async () => {
      const { service } = await createEnabledService();
      const id = await service.startTrace('op', { a: 1 });
      expect(id).toMatch(/^trace_/);
      expect(service.getMetrics().active_traces).toBe(1);
    });

    it('sends a trace with the expected API payload shape and clears it', async () => {
      const { service } = await createEnabledService();
      const id = await service.startTrace(
        'llm_op',
        { prompt: 'hi' },
        { model: 'm' }
      );
      await service.endTrace(id, { text: 'out' });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe('https://opik.example.com/v1/traces');
      expect(options.method).toBe('POST');
      expect(options.headers.Authorization).toBe('Bearer test-api-key');
      expect(options.headers['Content-Type']).toBe('application/json');

      const payload = JSON.parse(options.body);
      expect(payload).toMatchObject({
        id,
        project_name: 'PersonalFlow_CRM',
        name: 'llm_op',
        input: { prompt: 'hi' },
        output: { text: 'out' },
        metadata: { model: 'm' },
        tags: ['kg_operation'],
      });
      expect(typeof payload.start_time).toBe('string');
      expect(typeof payload.end_time).toBe('string');
      // trace removed from active set after send
      expect(service.getMetrics().active_traces).toBe(0);
    });

    it('endTrace on unknown id is a no-op and does not call fetch', async () => {
      const { service } = await createEnabledService();
      await service.endTrace('nope', {});
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('endTrace serializes error info into error_info field', async () => {
      const { service } = await createEnabledService();
      const id = await service.startTrace('op', {});
      await service.endTrace(id, undefined, 'boom');
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.error_info).toBe('boom');
    });
  });

  describe('spans', () => {
    it('startSpan returns "disabled" when disabled', async () => {
      getOAuthCredentialMock.mockResolvedValue(null);
      const { service } = createService();
      await service.initialize();
      expect(await service.startSpan('t', 's')).toBe('disabled');
    });

    it('tracks and removes spans', async () => {
      const { service } = await createEnabledService();
      const spanId = await service.startSpan('trace-1', 'span');
      expect(spanId).toMatch(/^span_/);
      expect(service.getMetrics().active_spans).toBe(1);
      await service.endSpan(spanId);
      expect(service.getMetrics().active_spans).toBe(0);
    });
  });

  describe('track helpers', () => {
    it('trackLLMCall opens and closes a trace with provider/model metadata', async () => {
      const { service } = await createEnabledService();
      const config: LLMCallConfig = {
        operation: 'classify',
        provider: 'ollama',
        model: 'gemma',
        input: { p: 1 },
        output: { r: 2 },
        metadata: { extra: true },
      };
      await service.trackLLMCall(config);
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.name).toBe('llm_classify');
      expect(payload.metadata).toMatchObject({
        provider: 'ollama',
        model: 'gemma',
        extra: true,
      });
      expect(payload.output).toEqual({ r: 2 });
    });

    it('trackVectorOperation traces with entity type', async () => {
      const { service } = await createEnabledService();
      await service.trackVectorOperation('generate', 'Contact' as never, {
        k: 1,
      });
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.name).toBe('vector_generate');
      expect(payload.input).toEqual({ entity_type: 'Contact' });
      expect(payload.output).toEqual({ success: true });
    });

    it('trackSearchOperation records result count and duration', async () => {
      const { service } = await createEnabledService();
      await service.trackSearchOperation('semantic', { q: 'x' }, 5, 42);
      const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(payload.name).toBe('search_semantic');
      expect(payload.metadata).toMatchObject({
        result_count: 5,
        duration_ms: 42,
      });
      expect(payload.output).toEqual({ result_count: 5 });
    });

    it('track helpers are no-ops when disabled', async () => {
      getOAuthCredentialMock.mockResolvedValue(null);
      const { service } = createService();
      await service.initialize();
      await service.trackLLMCall({
        operation: 'o',
        provider: 'p',
        model: 'm',
        input: {},
        output: {},
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('retry behaviour', () => {
    it('does not retry on 401 and swallows the error inside endTrace', async () => {
      const { service } = await createEnabledService();
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ message: 'nope' }), { status: 401 })
      );
      const id = await service.startTrace('op', {});
      await expect(service.endTrace(id, {})).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('retries 5xx up to MAX_RETRIES then succeeds when a later attempt is ok', async () => {
      vi.useFakeTimers();
      try {
        const { service } = await createEnabledService();
        fetchMock
          .mockResolvedValueOnce(new Response(null, { status: 500 }))
          .mockResolvedValueOnce(new Response(null, { status: 200 }));
        const id = await service.startTrace('op', {});
        const p = service.endTrace(id, {});
        await vi.runAllTimersAsync();
        await p;
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('flush + revokeConsent', () => {
    it('flush ends all active traces', async () => {
      const { service } = await createEnabledService();
      await service.startTrace('a', {});
      await service.startTrace('b', {});
      expect(service.getMetrics().active_traces).toBe(2);
      await service.flush();
      expect(service.getMetrics().active_traces).toBe(0);
    });

    it('revokeConsent disables the service and updates consent entities', async () => {
      const { service, entityService } = await createEnabledService();
      await service.revokeConsent();
      expect(service.isEnabled()).toBe(false);
      expect(entityService.updateEntity).toHaveBeenCalledWith(
        'consent-1',
        expect.objectContaining({ granted: false })
      );
    });
  });
});
