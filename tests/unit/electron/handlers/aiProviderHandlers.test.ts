import { vi, describe, it, expect, beforeEach } from 'vitest';

// ── Mocks ──

// This file covers the cloud tier as it behaves when it is ENABLED, so the
// cloud code paths keep their coverage while `CLOUD_AI_PROVIDERS_ENABLED` is
// false in production. The shipped (disabled) behaviour — handlers refusing
// cloud requests outright — is asserted in
// `aiProviderHandlers.cloudDisabled.test.ts`.
vi.mock('../../../../src/shared/featureFlags', () => ({
  CLOUD_AI_PROVIDERS_ENABLED: true,
}));

const mockStoreIntegrationCredentials = vi
  .fn()
  .mockResolvedValue({ success: true });
const mockGetIntegrationCredentials = vi.fn().mockResolvedValue(null);
const mockDeleteIntegrationCredentials = vi
  .fn()
  .mockResolvedValue({ success: true });

vi.mock('../../../../src/services/kg/SecureConfigService', () => ({
  SecureConfigService: class MockSecureConfigService {
    storeIntegrationCredentials = mockStoreIntegrationCredentials;
    getIntegrationCredentials = mockGetIntegrationCredentials;
    deleteIntegrationCredentials = mockDeleteIntegrationCredentials;
  },
}));

const mockAuditLogEvent = vi.fn().mockResolvedValue({ success: true });
vi.mock('../../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedAuditLogService: () => () => ({
    logEvent: mockAuditLogEvent,
  }),
}));

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/test-userData' },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Mock the factory
const mockRegister = vi.fn();
const mockFactory = { register: mockRegister } as any;

// Mock services
const mockSetSetting = vi.fn().mockResolvedValue({ success: true });
const mockGetSetting = vi.fn().mockResolvedValue({ success: false });
const mockGetLocalAIStatus = vi.fn();
const mockCanChat = vi.fn();
const mockAdoptFoundLocalModel = vi.fn();
const mockGetLocalModelChoices = vi.fn();
const mockSetLocalModel = vi.fn();
const mockServices = {
  db: {},
  kgSettingsService: {
    setSetting: mockSetSetting,
    getSetting: mockGetSetting,
  },
  aiProviderManager: {
    getLocalAIStatus: mockGetLocalAIStatus,
    canChat: mockCanChat,
    adoptFoundLocalModel: mockAdoptFoundLocalModel,
    getLocalModelChoices: mockGetLocalModelChoices,
    setLocalModel: mockSetLocalModel,
  },
} as any;

// Import after mocks
import {
  ANTHROPIC_CONNECTION_TEST_MODEL,
  registerAiProviderHandlers,
} from '../../../../src/electron/handlers/migrated/aiProviderHandlers';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';
import { makeLocalAIStatus } from '../../../helpers/fakeLocalAIStatus';

describe('aiProviderHandlers', () => {
  let handlers: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRegister.mockReset();

    // Register handlers to capture them
    mockGetLocalAIStatus.mockResolvedValue(makeLocalAIStatus('not_running'));
    mockCanChat.mockResolvedValue(false);
    registerAiProviderHandlers(mockFactory, mockServices);

    // Build a map of channel -> handler
    handlers = {};
    for (const call of mockRegister.mock.calls) {
      const config = call[0];
      handlers[config.channel] = bindServiceRequirement(config);
    }
  });

  it('registers all expected channels', () => {
    const channels = mockRegister.mock.calls.map(
      (call: any[]) => call[0].channel
    );
    expect(channels).toContain('ai:saveApiKey');
    expect(channels).toContain('ai:hasApiKey');
    expect(channels).toContain('ai:deleteApiKey');
    expect(channels).toContain('ai:getMaskedApiKey');
    expect(channels).toContain('ai:testConnection');
    expect(channels).toContain('ai:getLocalModelInfoV2');
    expect(channels).toContain('ai:deleteLocalModel');
    expect(channels).toContain('ai:redownloadLocalModel');
    expect(channels).toContain('ai:resetUsage');
    expect(channels).toContain('ai:getLocalAIStatus');
    expect(channels).toContain('ai:adoptFoundLocalModel');
    expect(channels).toContain('ai:getLocalModelChoices');
    expect(channels).toContain('ai:setLocalModel');
    // Story 91.10: the legacy adapter is gone with the old Settings card.
    expect(channels).not.toContain('ai:getOllamaStatus');
  });

  // ── Settings model picker (Story 91.10) ──

  it('ai:getLocalModelChoices returns the manager choices', async () => {
    const choices = {
      current: 'qwen3.5:4b-q4_K_M',
      choices: [{ model: 'qwen3.5:4b-q4_K_M', kind: 'default' }],
    };
    mockGetLocalModelChoices.mockResolvedValue(choices);

    const result = await handlers['ai:getLocalModelChoices'](
      {},
      {} as any,
      {} as any
    );

    expect(mockGetLocalModelChoices).toHaveBeenCalledWith();
    expect(result).toEqual({ success: true, data: choices });
  });

  it('ai:setLocalModel passes the model to the manager and returns its status', async () => {
    const status = makeLocalAIStatus('model_missing', {
      model: 'qwen3.5:9b-q4_K_M',
    });
    mockSetLocalModel.mockResolvedValue(status);

    const result = await handlers['ai:setLocalModel'](
      { model: 'qwen3.5:9b-q4_K_M' },
      {} as any,
      {} as any
    );

    expect(mockSetLocalModel).toHaveBeenCalledWith('qwen3.5:9b-q4_K_M');
    expect(result).toEqual({ success: true, data: status });
  });

  it('the picker channels are rate limited and validated', () => {
    const configs = mockRegister.mock.calls.map((call: any[]) => call[0]);
    const choices = configs.find(
      (c: any) => c.channel === 'ai:getLocalModelChoices'
    );
    const set = configs.find((c: any) => c.channel === 'ai:setLocalModel');
    expect(choices.rateLimit).toEqual({ maxRequests: 60, windowMs: 60000 });
    expect(choices.schema.safeParse({}).success).toBe(true);
    expect(set.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    expect(set.schema.safeParse({ model: 'qwen3.5:9b-q4_K_M' }).success).toBe(
      true
    );
    expect(set.schema.safeParse({ model: '' }).success).toBe(false);
    expect(set.schema.safeParse({ model: 'x'.repeat(257) }).success).toBe(
      false
    );
    expect(set.schema.safeParse({}).success).toBe(false);
  });

  it.each(['ai:getLocalModelChoices', 'ai:setLocalModel'])(
    '%s without a manager is SERVICE_UNAVAILABLE',
    async (channel) => {
      mockRegister.mockReset();
      registerAiProviderHandlers(mockFactory, {
        ...mockServices,
        aiProviderManager: null,
      });
      const config = mockRegister.mock.calls
        .map((call: any[]) => call[0])
        .find((c: any) => c.channel === channel);
      const result = await bindServiceRequirement(config)(
        { model: 'qwen3.5:9b-q4_K_M' },
        {} as any,
        {} as any
      );
      expect(result.success).toBe(false);
      expect(mockGetLocalModelChoices).not.toHaveBeenCalled();
      expect(mockSetLocalModel).not.toHaveBeenCalled();
    }
  );

  // ── Use this model (Story 91.9) ──

  it('ai:adoptFoundLocalModel passes the model to the manager and returns its status', async () => {
    const status = makeLocalAIStatus('ready', { model: 'llama3.2:3b' });
    mockAdoptFoundLocalModel.mockResolvedValue(status);

    const result = await handlers['ai:adoptFoundLocalModel'](
      { model: 'llama3.2:3b' },
      {} as any,
      {} as any
    );

    expect(mockAdoptFoundLocalModel).toHaveBeenCalledWith('llama3.2:3b');
    expect(result).toEqual({ success: true, data: status });
  });

  it('ai:adoptFoundLocalModel is rate limited at 30/min and needs a model', () => {
    const config = mockRegister.mock.calls
      .map((call: any[]) => call[0])
      .find((c: any) => c.channel === 'ai:adoptFoundLocalModel');
    expect(config.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    expect(config.schema.safeParse({ model: 'llama3.2:3b' }).success).toBe(
      true
    );
    expect(config.schema.safeParse({ model: '' }).success).toBe(false);
    expect(config.schema.safeParse({}).success).toBe(false);
  });

  it('ai:adoptFoundLocalModel without a manager is SERVICE_UNAVAILABLE', async () => {
    mockRegister.mockReset();
    registerAiProviderHandlers(mockFactory, {
      ...mockServices,
      aiProviderManager: null,
    });
    const config = mockRegister.mock.calls
      .map((call: any[]) => call[0])
      .find((c: any) => c.channel === 'ai:adoptFoundLocalModel');
    const result = await bindServiceRequirement(config)(
      { model: 'llama3.2:3b' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
    expect(mockAdoptFoundLocalModel).not.toHaveBeenCalled();
  });

  // ── Local AI status (Story 91.2) ──

  it('ai:getLocalAIStatus returns the cached status, or a fresh read with recheck', async () => {
    const status = makeLocalAIStatus('model_missing');
    mockGetLocalAIStatus.mockResolvedValue(status);

    const cached = await handlers['ai:getLocalAIStatus'](
      {},
      {} as any,
      {} as any
    );
    expect(cached).toEqual({ success: true, data: status });
    expect(mockGetLocalAIStatus).toHaveBeenLastCalledWith({ recheck: false });

    await handlers['ai:getLocalAIStatus'](
      { recheck: true },
      {} as any,
      {} as any
    );
    expect(mockGetLocalAIStatus).toHaveBeenLastCalledWith({ recheck: true });
  });

  it('ai:getLocalAIStatus allows the 3 s recheck (120/min) and validates recheck', () => {
    const config = mockRegister.mock.calls
      .map((call: any[]) => call[0])
      .find((c: any) => c.channel === 'ai:getLocalAIStatus');
    expect(config.rateLimit).toEqual({ maxRequests: 120, windowMs: 60000 });
    expect(config.schema.safeParse({ recheck: true }).success).toBe(true);
    expect(config.schema.safeParse({}).success).toBe(true);
    expect(config.schema.safeParse({ recheck: 'yes' }).success).toBe(false);
  });

  it('ai:getLocalAIStatus without a manager is SERVICE_UNAVAILABLE', async () => {
    mockRegister.mockReset();
    registerAiProviderHandlers(mockFactory, {
      ...mockServices,
      aiProviderManager: null,
    });
    const config = mockRegister.mock.calls
      .map((call: any[]) => call[0])
      .find((c: any) => c.channel === 'ai:getLocalAIStatus');
    const result = await bindServiceRequirement(config)(
      {},
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
  });

  // ── saveApiKey ──

  it('saveApiKey stores key via SecureConfigService', async () => {
    const result = await handlers['ai:saveApiKey'](
      { provider: 'anthropic', api_key: 'sk-test-123' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(true);
    expect(mockStoreIntegrationCredentials).toHaveBeenCalledWith(
      'ai_anthropic',
      { access_token: 'sk-test-123' }
    );
    expect(mockSetSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'ai.anthropic.configured',
        value: 'true',
      })
    );
  });

  // ── hasApiKey ──

  it('hasApiKey returns configured status for all providers', async () => {
    mockGetIntegrationCredentials
      .mockResolvedValueOnce({ access_token: 'sk-key-1' }) // anthropic
      .mockResolvedValueOnce(null) // openai
      .mockResolvedValueOnce({ access_token: 'mk-key-1' }); // mistral

    const result = await handlers['ai:hasApiKey']({}, {} as any, {} as any);
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      anthropic: true,
      openai: false,
      mistral: true,
    });
  });

  // ── deleteApiKey ──

  it('deleteApiKey removes key via SecureConfigService', async () => {
    const result = await handlers['ai:deleteApiKey'](
      { provider: 'openai' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(true);
    expect(mockDeleteIntegrationCredentials).toHaveBeenCalledWith('ai_openai');
    expect(mockSetSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'ai.openai.configured',
        value: 'false',
      })
    );
  });

  // ── getMaskedApiKey ──

  it('getMaskedApiKey returns masked key when stored', async () => {
    mockGetIntegrationCredentials.mockResolvedValue({
      access_token: 'sk-abcdefghijklmnop',
    });
    const result = await handlers['ai:getMaskedApiKey'](
      { provider: 'anthropic' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(true);
    expect(result.data.maskedKey).toBe('sk-a...mnop');
  });

  it('getMaskedApiKey returns null when no key stored', async () => {
    mockGetIntegrationCredentials.mockResolvedValue(null);
    const result = await handlers['ai:getMaskedApiKey'](
      { provider: 'openai' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(true);
    expect(result.data.maskedKey).toBeNull();
  });

  // ── deleteLocalModel ──

  it('deleteLocalModel returns error when no fallback available', async () => {
    // Local AI not ready (the cached status read, never a probe here)
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    mockCanChat.mockResolvedValue(false);
    // No cloud keys
    mockGetIntegrationCredentials.mockResolvedValue(null);

    const result = await handlers['ai:deleteLocalModel'](
      {},
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe('LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK');
    // The fallback check is canChat() (cached status): no fetch here.
    expect(mockCanChat).toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('deleteLocalModel is allowed when local AI is ready and no cloud key exists', async () => {
    mockCanChat.mockResolvedValue(true);
    mockGetIntegrationCredentials.mockResolvedValue(null);

    const result = await handlers['ai:deleteLocalModel'](
      {},
      {} as any,
      {} as any
    );

    expect(result.success).toBe(true);
    expect(result.data.fallbackProvider).toBe('Ollama');
    expect(mockGetIntegrationCredentials).not.toHaveBeenCalled();
  });

  // ── resetUsage ──

  it('resetUsage zeros all counters', async () => {
    const result = await handlers['ai:resetUsage']({}, {} as any, {} as any);
    expect(result.success).toBe(true);
    // Should have been called for all 6 usage keys + resetDate
    expect(mockSetSetting).toHaveBeenCalledTimes(7);
    expect(mockSetSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'ai.usage.anthropic.promptTokens',
        value: '0',
      })
    );
    expect(mockSetSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'ai.usage.resetDate',
      })
    );
  });

  // ── redownloadLocalModel ──

  it('redownloadLocalModel refuses with LOCAL_MODEL_RETIRED and writes no setting (Story 91.3)', async () => {
    const result = await handlers['ai:redownloadLocalModel'](
      {},
      {} as any,
      {} as any
    );
    expect(result).toEqual({ success: false, error: 'LOCAL_MODEL_RETIRED' });
    expect(mockSetSetting).not.toHaveBeenCalled();
  });

  it('redownloadLocalModel refuses the same way without any service', async () => {
    mockRegister.mockReset();
    registerAiProviderHandlers(mockFactory, {
      db: null,
      kgSettingsService: null,
    } as any);
    const config = mockRegister.mock.calls
      .map((call: any[]) => call[0])
      .find((c: any) => c.channel === 'ai:redownloadLocalModel');
    expect(config.requires).toBeUndefined();
    const result = await bindServiceRequirement(config)(
      {},
      {} as any,
      {} as any
    );
    expect(result).toEqual({ success: false, error: 'LOCAL_MODEL_RETIRED' });
  });

  // ── kgSettingsService null ──

  it('saveApiKey returns error when settings service unavailable', async () => {
    const noSettingsServices = { db: {}, kgSettingsService: null } as any;
    mockRegister.mockReset();
    registerAiProviderHandlers(mockFactory, noSettingsServices);

    const handlerMap: Record<string, any> = {};
    for (const call of mockRegister.mock.calls) {
      handlerMap[call[0].channel] = bindServiceRequirement(call[0]);
    }

    const result = await handlerMap['ai:saveApiKey'](
      { provider: 'anthropic', api_key: 'sk-test' },
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe('Settings service not available');
  });

  // ── testConnection (anthropic) ──

  it('tests an Anthropic key against a current model, not a retired one', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ model: 'claude-sonnet-5-5' }), {
        status: 200,
      })
    );
    try {
      const result = await handlers['ai:testConnection'](
        { provider: 'anthropic', api_key: 'sk-ant-test' },
        {} as any,
        {} as any
      );

      expect(result).toEqual({
        success: true,
        data: { connected: true, model_name: 'claude-sonnet-5-5' },
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      const body = JSON.parse(String((init as RequestInit).body));
      expect(body.model).toBe(ANTHROPIC_CONNECTION_TEST_MODEL);
      expect(ANTHROPIC_CONNECTION_TEST_MODEL).toBe('claude-sonnet-5-5');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('reports the pinged model when the Anthropic response names none', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    try {
      const result = await handlers['ai:testConnection'](
        { provider: 'anthropic', api_key: 'sk-ant-test' },
        {} as any,
        {} as any
      );

      expect(result.data).toEqual({
        connected: true,
        model_name: ANTHROPIC_CONNECTION_TEST_MODEL,
      });
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
