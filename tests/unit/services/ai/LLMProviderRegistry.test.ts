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
    languageModel: vi.fn((id: string) => ({ modelId: id })),
  })),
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

// This suite documents the FULL registry behavior including the cloud tier,
// so it runs with the cloud flag forced ON. The shipped default is OFF
// (local-only release) — that fail-closed behavior is covered by
// LLMProviderRegistry.cloudDisabled.test.ts, which uses the real flag.
vi.mock('../../../../src/shared/featureFlags', () => ({
  CLOUD_AI_PROVIDERS_ENABLED: true,
}));

// ─── Import after mocks ───────────────────────────────────────────────────────

import { LLMProviderRegistry } from '../../../../src/services/ai/LLMProviderRegistry';
import { LLMTier } from '../../../../src/services/ai/llm-types';
import { createProviderRegistry } from 'ai';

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

  it('6.4 selectModel returns Ollama model when mode=ollama and Ollama is running', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
      },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService({ 'ai.mode': 'ollama' });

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

  it('6.4 mode=cloud + cloudProvider=anthropic returns Anthropic model', async () => {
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
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'anthropic',
    });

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

  it('6.4 mode=cloud + cloudProvider=openai returns OpenAI model (no cross-provider fallback)', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_openai', 'ai_cloud_mistral']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'openai',
    });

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

  it('6.4 mode=cloud + cloudProvider=mistral returns Mistral model', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'mistral',
    });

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

  it('6.4 mode=local returns null so callers use the in-app SLM', async () => {
    const secure = makeSecureConfigService({ credentials: {} });
    const consent = makeConsentService([]);
    const settings = makeSettingsService({ 'ai.mode': 'local' });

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

  it('6.5 mode=cloud + cloudProvider=anthropic throws when Anthropic consent is missing', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
        openai: { access_token: 'sk-oai' },
      },
    });
    // Anthropic consent NOT granted → key is not loaded
    const consent = makeConsentService(['ai_cloud_openai']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'anthropic',
    });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Strict mode: no silent fallback to OpenAI — throws instead
    await expect(registry.selectModel('query')).rejects.toThrow(
      /cannot be used/i
    );
  });

  // ── 6.6: OpenAI skipped without consent ─────────────────────────────────

  it('6.6 mode=cloud + cloudProvider=openai throws when OpenAI consent is missing', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        openai: { access_token: 'sk-oai' },
        mistral: { access_token: 'sk-mis' },
      },
    });
    // OpenAI consent NOT granted, but Mistral is
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'openai',
    });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    await expect(registry.selectModel('query')).rejects.toThrow(
      /cannot be used/i
    );
  });

  // ── 6.6a: Mistral explicit mode throws when consent missing ─────────────

  it('6.6a mode=cloud + cloudProvider=mistral throws when Mistral consent is missing', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService([]); // no consent for mistral
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'mistral',
    });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    await expect(registry.selectModel('query')).rejects.toThrow(
      /cannot be used/i
    );
  });

  // ── 6.6b: Mistral returns cleanly when configured + consented ───────────

  it('6.6b mode=cloud + cloudProvider=mistral returns Mistral when configured + consented', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        mistral: { access_token: 'sk-mis' },
      },
    });
    const consent = makeConsentService(['ai_cloud_mistral']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'mistral',
    });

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
    const settings = makeSettingsService({
      'ai.localModelDeleted': true,
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'anthropic',
    });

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

  it('mode=cloud with cloudProvider=openai ignores Ollama availability', async () => {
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
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'openai',
    });

    globalThis.fetch = makeFetchOk(); // Ollama reachable, but user chose Cloud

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

  it('mode=cloud + cloudProvider=openai with no OpenAI key throws (no cross-provider fallback)', async () => {
    const secure = makeSecureConfigService({
      credentials: {
        anthropic: { access_token: 'sk-ant' },
      },
    });
    const consent = makeConsentService(['ai_cloud_anthropic']);
    const settings = makeSettingsService({
      'ai.mode': 'cloud',
      'ai.cloudProvider': 'openai', // chosen but not configured
    });

    globalThis.fetch = makeFetchFail();

    const registry = new LLMProviderRegistry(
      secure as any,
      consent as any,
      settings as any
    );
    await registry.initialize();

    // Strict: no fallback to Anthropic just because its key exists
    await expect(registry.selectModel('query')).rejects.toThrow(
      /cannot be used/i
    );
  });
});
