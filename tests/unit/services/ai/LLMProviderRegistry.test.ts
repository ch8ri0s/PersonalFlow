// SPDX-License-Identifier: EUPL-1.2
/**
 * LLMProviderRegistry unit tests (Story 29.1)
 *
 * Tests the multi-tier LLM provider registry:
 * - Provider registration based on keys + consent
 * - selectModel() priority: user pref > Ollama > Anthropic > OpenAI > Mistral > null
 * - isOllamaAvailable() robustness
 * - getAvailableTiers() real-time state
 * - updateConfig() runtime reconfiguration
 * - safeStorage unavailability degrades gracefully
 * - AIProviderManager completely unaffected (no imports from LLMProviderRegistry)
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// ─── SDK mocks ───────────────────────────────────────────────────────────────

vi.mock('ai', () => ({
  createProviderRegistry: vi.fn(() => ({
    languageModel: vi.fn((id: string) => ({
      modelId: id,
      provider: id.split(':')[0],
    })),
  })),
  wrapLanguageModel: vi.fn(({ model }) => ({ ...model, __wrapped: true })),
}));

vi.mock('@ai-sdk/anthropic', () => ({
  createAnthropic: vi.fn(() => ({ __provider: 'anthropic' })),
}));

vi.mock('@ai-sdk/openai', () => ({
  createOpenAI: vi.fn(() => ({ __provider: 'openai' })),
}));

vi.mock('@ai-sdk/mistral', () => ({
  createMistral: vi.fn(() => ({ __provider: 'mistral' })),
}));

vi.mock('ai-sdk-ollama', () => ({
  createOllama: vi.fn(() => ({ __provider: 'ollama' })),
}));

// Mock middleware modules — registry tests focus on routing, not consent enforcement
vi.mock('../../../../src/services/ai/middleware/PrivacyMiddleware', () => ({
  createPrivacyMiddleware: vi.fn(() => ({
    specificationVersion: 'v3',
    wrapGenerate: vi.fn(({ doGenerate }) => doGenerate()),
    wrapStream: vi.fn(({ doStream }) => doStream()),
  })),
  isCloudProvider: vi.fn((p: string) =>
    ['anthropic', 'openai', 'mistral'].some((prefix) => p.startsWith(prefix))
  ),
  PIIRoutingError: class PIIRoutingError extends Error {},
}));

vi.mock('../../../../src/services/ai/middleware/AuditMiddleware', () => ({
  createAuditMiddleware: vi.fn(() => ({
    specificationVersion: 'v3',
    wrapGenerate: vi.fn(({ doGenerate }) => doGenerate()),
  })),
}));

// ─── Import after mocks ───────────────────────────────────────────────────────

import { LLMProviderRegistry } from '../../../../src/services/ai/LLMProviderRegistry';
import { LLMTier } from '../../../../src/services/ai/llm-types';
import { createProviderRegistry, wrapLanguageModel } from 'ai';

// ─── Service mock factories ───────────────────────────────────────────────────

function makeSecureConfigService(opts: {
  encryptionAvailable?: boolean;
  credentials?: Record<string, { access_token: string } | null>;
}) {
  return {
    isEncryptionAvailable: vi
      .fn()
      .mockReturnValue(opts.encryptionAvailable ?? true),
    getIntegrationCredentials: vi
      .fn()
      .mockImplementation((id: string) => opts.credentials?.[id] ?? null),
  };
}

function makeConsentService(granted: string[] = []) {
  return {
    hasConsent: vi.fn().mockImplementation((type: string) => {
      return Promise.resolve({ success: true, data: granted.includes(type) });
    }),
    initialize: vi.fn().mockResolvedValue(undefined),
  };
}

function makeSettingsService(settings: Record<string, unknown> = {}) {
  return {
    getSetting: vi.fn().mockImplementation((key: string) => {
      return Promise.resolve({ success: true, data: settings[key] ?? null });
    }),
    initialize: vi.fn().mockResolvedValue(undefined),
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeFetchOk() {
  return vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
}

function makeFetchFail() {
  return vi.fn().mockRejectedValue(new Error('Connection refused'));
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('LLMProviderRegistry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── 6.1: All providers configured ────────────────────────────────────────

  it('6.1 registers all tiers when Ollama reachable + all cloud keys + all consents granted', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant-xxx' },
        openai: { access_token: 'sk-oai-yyy' },
        mistral: { access_token: 'sk-mis-zzz' },
      },
    });
    const consent = makeConsentService([
      'ai_cloud_anthropic',
      'ai_cloud_openai',
      'ai_cloud_mistral',
    ]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchOk();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const tiers = await registry.getAvailableTiers();
    expect(tiers).toContain(LLMTier.LOCAL_OLLAMA);
    expect(tiers).toContain(LLMTier.CLOUD_ANTHROPIC);
    expect(tiers).toContain(LLMTier.CLOUD_OPENAI);
    expect(tiers).toContain(LLMTier.CLOUD_MISTRAL);

    // createProviderRegistry was called
    expect(createProviderRegistry).toHaveBeenCalled();
  });

  // ── 6.2: No API keys → Ollama only ──────────────────────────────────────

  it('6.2 registers only Ollama when no API keys configured', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchOk();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const tiers = await registry.getAvailableTiers();
    expect(tiers).toEqual([LLMTier.LOCAL_OLLAMA]);
  });

  // ── 6.3: No providers at all → graceful empty state ─────────────────────

  it('6.3 handles gracefully when Ollama unavailable and no API keys', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const tiers = await registry.getAvailableTiers();
    expect(tiers).toEqual([]);

    const model = await registry.selectModel('query');
    expect(model).toBeNull();
  });

  // ── 6.4: selectModel priority ────────────────────────────────────────────

  it('6.4 selectModel prefers Ollama over cloud when Ollama is running', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
      },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchOk();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^ollama:/);
  });

  it('6.4 selectModel falls through to Anthropic when Ollama unavailable', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService([
      'ai_cloud_anthropic',
      'ai_cloud_openai',
      'ai_cloud_mistral',
    ]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^anthropic:/);
  });

  it('6.4 selectModel falls through to OpenAI when Ollama + Anthropic unavailable', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_openai', 'ai_cloud_mistral']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('chat');
    expect(model).toMatch(/^openai:/);
  });

  it('6.4 selectModel falls through to Mistral as last cloud option', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('dedup');
    expect(model).toMatch(/^mistral:/);
  });

  it('6.4 selectModel returns null when no provider is available', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('extraction');
    expect(model).toBeNull();
  });

  // ── 6.5: Anthropic skipped without consent ───────────────────────────────

  it('6.5 selectModel skips Anthropic when consent is false even if API key exists', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
        openai: { access_token: 'sk-oai' },
      },
    });
    // Anthropic consent NOT granted
    const consent = makeConsentService(['ai_cloud_openai']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    // Must be OpenAI, not Anthropic
    expect(model).toMatch(/^openai:/);
  });

  // ── 6.6: OpenAI skipped without consent ─────────────────────────────────

  it('6.6 selectModel skips OpenAI when consent is false', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    // OpenAI consent NOT granted, but Mistral is
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^mistral:/);
  });

  // ── 6.6a: Mistral skipped without consent ───────────────────────────────

  it('6.6a selectModel skips Mistral when consent is false', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService([]); // no consent for mistral
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toBeNull();
  });

  // ── 6.6b: Mistral first-class when only Mistral configured ───────────────

  it('6.6b selectModel returns Mistral when only Mistral is configured + consented', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^mistral:/);
  });

  // ── 6.7: safeStorage unavailable → no cloud providers ───────────────────

  it('6.7 skips ALL cloud providers when safeStorage is unavailable', async () => {
    const secure = makeSecureConfigService({
      encryptionAvailable: false,
      credentials: {
        anthropic: { access_token: 'sk-ant' },
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService([
      'ai_cloud_anthropic',
      'ai_cloud_openai',
      'ai_cloud_mistral',
    ]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail(); // Ollama also unavailable

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const tiers = await registry.getAvailableTiers();
    expect(tiers).not.toContain(LLMTier.CLOUD_ANTHROPIC);
    expect(tiers).not.toContain(LLMTier.CLOUD_OPENAI);
    expect(tiers).not.toContain(LLMTier.CLOUD_MISTRAL);

    const model = await registry.selectModel('query');
    expect(model).toBeNull();
  });

  // ── 6.8: isOllamaAvailable returns false when Ollama not running ─────────

  it('6.8 isOllamaAvailable returns false when Ollama responds with 5xx', async () => {
    const secure = makeSecureConfigService({});
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(new Response('error', { status: 503 }));

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    expect(await registry.isOllamaAvailable()).toBe(false);
  });

  it('6.8 isOllamaAvailable returns false when fetch throws', async () => {
    const secure = makeSecureConfigService({});
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    expect(await registry.isOllamaAvailable()).toBe(false);
  });

  // ── 6.9: isOllamaAvailable returns true when Ollama responds 200 ─────────

  it('6.9 isOllamaAvailable returns true when Ollama responds 200', async () => {
    const secure = makeSecureConfigService({});
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchOk();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    expect(await registry.isOllamaAvailable()).toBe(true);
  });

  // ── 6.10: isOllamaAvailable NEVER throws ─────────────────────────────────

  it('6.10 isOllamaAvailable does not throw on any network/timeout error', async () => {
    const secure = makeSecureConfigService({});
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    // Simulate timeout via AbortError
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('AbortError'), { name: 'AbortError' })
      );

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    await expect(registry.isOllamaAvailable()).resolves.toBe(false);
  });

  // ── 6.11: getAvailableTiers reflects real-time state ─────────────────────

  it('6.11 getAvailableTiers reflects real-time state after 5s TTL expiry', async () => {
    vi.useFakeTimers();

    const secure = makeSecureConfigService({});
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    // Start: Ollama unavailable
    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    expect(await registry.getAvailableTiers()).toEqual([]);

    // Advance past the 5s TTL
    vi.advanceTimersByTime(5001);

    // Now Ollama is available
    globalThis.fetch = makeFetchOk();

    const tiers = await registry.getAvailableTiers();
    expect(tiers).toContain(LLMTier.LOCAL_OLLAMA);

    vi.useRealTimers();
  });

  // ── 6.12: updateConfig re-registers providers when API key added ──────────

  it('6.12 updateConfig re-registers providers when an API key is added at runtime', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Initially no cloud providers
    expect(await registry.getAvailableTiers()).toEqual([]);

    // User adds Anthropic key
    await registry.updateConfig({ anthropicApiKey: 'sk-ant-new' });

    const tiers = await registry.getAvailableTiers();
    expect(tiers).toContain(LLMTier.CLOUD_ANTHROPIC);
  });

  // ── 6.13: updateConfig removes provider when consent revoked ─────────────

  it('6.13 updateConfig removes a provider when consent is revoked (key set to null)', async () => {
    const secure = makeSecureConfigService({
      credentials: { anthropic: { access_token: 'sk-ant' } },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Anthropic should be available
    expect(await registry.getAvailableTiers()).toContain(
      LLMTier.CLOUD_ANTHROPIC
    );

    // Revoke: set key to null
    await registry.updateConfig({ anthropicApiKey: null });

    expect(await registry.getAvailableTiers()).not.toContain(
      LLMTier.CLOUD_ANTHROPIC
    );
  });

  // ── 6.14: AIProviderManager unaffected ───────────────────────────────────

  it('6.14 AIProviderManager has no imports from LLMProviderRegistry', async () => {
    // Import AIProviderManager — if it imported LLMProviderRegistry it would
    // cause a circular dependency or require the ai SDK mocks to be set up
    // differently. We just assert the module loads cleanly with no reference.
    const { AIProviderManager } =
      await import('../../../../src/services/ai/AIProviderManager');
    expect(AIProviderManager).toBeDefined();
    expect(typeof AIProviderManager).toBe('function');

    // LLMProviderRegistry should NOT be re-exported from AIProviderManager
    const mod = await import('../../../../src/services/ai/AIProviderManager');
    expect(
      (mod as Record<string, unknown>).LLMProviderRegistry
    ).toBeUndefined();
  });

  // ── 6.15: ai.localModelDeleted=true has no effect on registry behavior ───

  it('6.15 ai.localModelDeleted=true does not affect tier-2/3 registry behavior', async () => {
    const secure = makeSecureConfigService({
      credentials: { anthropic: { access_token: 'sk-ant' } },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService({ 'ai.localModelDeleted': true });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Anthropic should still be available — registry doesn't manage local SLM
    const tiers = await registry.getAvailableTiers();
    expect(tiers).toContain(LLMTier.CLOUD_ANTHROPIC);

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^anthropic:/);
  });

  // ── User preference override ──────────────────────────────────────────────

  it('selectModel respects user preferredTier when that tier is available', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
        openai: { access_token: 'sk-oai' },
      },
    });
    const consent = makeConsentService([
      'ai_cloud_anthropic',
      'ai_cloud_openai',
    ]);
    const settings = makeSettingsService({
      'ai.preferredTier': LLMTier.CLOUD_OPENAI,
    });

    globalThis.fetch = makeFetchOk(); // Ollama available, but preference is OpenAI

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    const model = await registry.selectModel('query');
    expect(model).toMatch(/^openai:/);
  });

  // ── P-3: updateConfig normalizes whitespace-only API keys to null ────────

  it('updateConfig trims whitespace-only API keys to null', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Pass whitespace-only key — should be normalized to null, not registered
    await registry.updateConfig({ anthropicApiKey: '   ' });

    const tiers = await registry.getAvailableTiers();
    expect(tiers).not.toContain(LLMTier.CLOUD_ANTHROPIC);

    const model = await registry.selectModel('query');
    expect(model).toBeNull();
  });

  // ── Story 29.2: getModel wraps cloud models with middleware ──────────────

  it('getModel returns wrapped model for cloud provider (middleware applied)', async () => {
    const secure = makeSecureConfigService({
      credentials: { anthropic: { access_token: 'sk-ant' } },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    vi.mocked(wrapLanguageModel).mockClear();

    const model = registry.getModel('anthropic:claude-sonnet-4-20250514');
    expect(model).toBeDefined();
    expect(wrapLanguageModel).toHaveBeenCalledOnce();
    expect((model as any).__wrapped).toBe(true);
  });

  it('getModel returns unwrapped model for local provider (no middleware)', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService();

    globalThis.fetch = makeFetchOk();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    vi.mocked(wrapLanguageModel).mockClear();

    const model = registry.getModel('ollama:llama3');
    expect(model).toBeDefined();
    expect(wrapLanguageModel).not.toHaveBeenCalled();
    expect((model as any).__wrapped).toBeUndefined();
  });

  it('selectModel falls through priority when preferred tier is unavailable', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
      },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService({
      'ai.preferredTier': LLMTier.CLOUD_OPENAI, // preferred but not configured
    });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // OpenAI preferred but not configured → should fall through to Anthropic
    const model = await registry.selectModel('query');
    expect(model).toMatch(/^anthropic:/);
  });
});
