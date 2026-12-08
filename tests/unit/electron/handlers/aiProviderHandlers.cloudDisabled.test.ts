// SPDX-License-Identifier: EUPL-1.2
/**
 * Shipped behaviour of the AI provider handlers while the cloud tier is
 * DISABLED (`CLOUD_AI_PROVIDERS_ENABLED === false`, the production default —
 * see `src/shared/featureFlags.ts`).
 *
 * Hiding the cloud UI in the renderer is not sufficient on its own: a user who
 * previously saved a cloud key still has one in SecureConfigService, and the
 * renderer is not a trust boundary. These tests pin the main-process half of
 * the gate — cloud requests are refused even if something manages to call the
 * channel directly, and a stored cloud key never counts as a fallback.
 *
 * The enabled-tier behaviour is covered in `aiProviderHandlers.test.ts`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';

// ── Mocks ──

vi.mock('../../../../src/shared/featureFlags', () => ({
  CLOUD_AI_PROVIDERS_ENABLED: false,
}));

const mockStoreIntegrationCredentials = vi
  .fn()
  .mockResolvedValue({ success: true });
// A leftover cloud key from before the tier was disabled.
const mockGetIntegrationCredentials = vi
  .fn()
  .mockResolvedValue({ access_token: 'sk-stored-before-the-flag-flipped' });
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

const mockRegister = vi.fn();
const mockFactory = { register: mockRegister } as any;

const mockSetSetting = vi.fn().mockResolvedValue({ success: true });
// Global cloud consent previously granted — must still not re-open the tier.
const mockGetSetting = vi.fn().mockResolvedValue({ success: true, data: true });
const mockServices = {
  db: {},
  kgSettingsService: {
    setSetting: mockSetSetting,
    getSetting: mockGetSetting,
  },
  aiProviderManager: {
    downloadLocalTextModel: vi.fn().mockResolvedValue({ modelId: 'gemma' }),
    // Local AI not ready (Story 91.2: the fallback check reads the status).
    getLocalAIStatus: vi.fn().mockResolvedValue({ state: 'not_running' }),
  },
} as any;

// Import after mocks
import { registerAiProviderHandlers } from '../../../../src/electron/handlers/migrated/aiProviderHandlers';

describe('aiProviderHandlers — cloud tier disabled', () => {
  let handlers: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRegister.mockReset();
    registerAiProviderHandlers(mockFactory, mockServices);
    handlers = {};
    for (const call of mockRegister.mock.calls) {
      const config = call[0];
      handlers[config.channel] = config.handler;
    }
  });

  // ── saveApiKey ──

  it.each(['anthropic', 'openai', 'mistral'])(
    'saveApiKey refuses to store a %s key and never touches SecureConfigService',
    async (provider) => {
      const result = await handlers['ai:saveApiKey'](
        { provider, api_key: 'sk-test-123' },
        {} as any,
        {} as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('CLOUD_AI_PROVIDERS_DISABLED');
      expect(mockStoreIntegrationCredentials).not.toHaveBeenCalled();
      expect(mockSetSetting).not.toHaveBeenCalled();
    }
  );

  // ── testConnection ──

  it.each(['anthropic', 'openai', 'mistral'])(
    'testConnection refuses to contact the %s endpoint',
    async (provider) => {
      const result = await handlers['ai:testConnection'](
        { provider },
        {} as any,
        {} as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('CLOUD_AI_PROVIDERS_DISABLED');
    }
  );

  // ── deleteLocalModel ──

  it('does not count a stored cloud key as a fallback when deleting the local model', async () => {
    // Local AI is not ready, so the only candidate fallback is the stored
    // cloud key + granted consent mocked above. With the tier disabled that
    // key is unreachable at runtime, so it must not be treated as a safety net.
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      const result = await handlers['ai:deleteLocalModel'](
        {},
        {} as any,
        {} as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK');
      expect(mockGetIntegrationCredentials).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
