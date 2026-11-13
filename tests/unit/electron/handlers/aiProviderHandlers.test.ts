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
const mockDownloadLocalTextModel = vi
  .fn()
  .mockResolvedValue({ modelId: 'onnx-community/gemma-3-1b-it-ONNX' });
const mockServices = {
  db: {},
  kgSettingsService: {
    setSetting: mockSetSetting,
    getSetting: mockGetSetting,
  },
  aiProviderManager: {
    downloadLocalTextModel: mockDownloadLocalTextModel,
  },
} as any;

// Import after mocks
import { registerAiProviderHandlers } from '../../../../src/electron/handlers/migrated/aiProviderHandlers';
import { bindServiceRequirement } from '../../../../src/electron/handlers/serviceRequirement';

describe('aiProviderHandlers', () => {
  let handlers: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRegister.mockReset();

    // Register handlers to capture them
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
    // Ollama not running (fetch throws)
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    // No cloud keys
    mockGetIntegrationCredentials.mockResolvedValue(null);

    const result = await handlers['ai:deleteLocalModel'](
      {},
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
    expect(result.error).toBe('LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK');

    globalThis.fetch = originalFetch;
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

  it('redownloadLocalModel clears deletion flag and triggers real download', async () => {
    const result = await handlers['ai:redownloadLocalModel'](
      {},
      {} as any,
      {} as any
    );
    expect(result.success).toBe(true);
    expect(mockSetSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'ai.localModelDeleted',
        value: 'false',
      })
    );
    expect(mockDownloadLocalTextModel).toHaveBeenCalled();
  });

  it('redownloadLocalModel restores deletion flag when download fails', async () => {
    mockDownloadLocalTextModel.mockRejectedValueOnce(new Error('network down'));
    const result = await handlers['ai:redownloadLocalModel'](
      {},
      {} as any,
      {} as any
    );
    expect(result.success).toBe(false);
    // First call: set to 'false' (initiating); second call: restored to 'true'
    const restoreCall = mockSetSetting.mock.calls.find(
      ([arg]) =>
        arg && arg.key === 'ai.localModelDeleted' && arg.value === 'true'
    );
    expect(restoreCall).toBeTruthy();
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
});
