// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.9 — "Use this model": `AIProviderManager.adoptFoundLocalModel`
 * saves `ai.model` only when a fresh status read is still
 * `other_model_available` with that found model, then reads again.
 *
 * Runs the REAL `LocalAIStatusService` behind a stubbed fetch (a fake
 * Ollama listing only `llama3.2:3b`), reading `ai.model` from the same
 * in-memory settings store the manager writes to, so adopt → ready is the
 * real probe matching the saved tag.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { LocalAIStatusService } from '../../../../src/services/ai/LocalAIStatusService';
import { resolveOllamaModel } from '../../../../src/services/ai/ollamaConfig';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { SettingsService } from '../../../../src/services/kg/SettingsService';
import { SUPPORTED_MAC } from '../../../helpers/fakeLocalAIStatus';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const FOUND = 'llama3.2:3b';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

function makeFakeOllama() {
  let down = false;
  const fetch = vi.fn(async (input: unknown) => {
    if (down) throw new TypeError('fetch failed');
    const url = String(input);
    if (url.endsWith('/api/version')) return json({ version: '9.9.9' });
    if (url.endsWith('/api/tags')) {
      return json({ models: [{ name: FOUND, size: 2_000_000_000 }] });
    }
    if (url.endsWith('/api/show')) return json({ capabilities: ['tools'] });
    return new Response('not found', { status: 404 });
  });
  return {
    fetch,
    setDown(value: boolean) {
      down = value;
    },
  };
}

function makeSettings(
  options: { failWrite?: boolean; throwOnWrite?: boolean } = {}
) {
  const store = new Map<string, unknown>();
  const setSetting = vi.fn(
    async (setting: { key: string; value: unknown; category?: string }) => {
      if (options.throwOnWrite) throw new Error('database closed');
      if (options.failWrite) return { success: false, error: 'locked' };
      store.set(setting.key, setting.value);
      return { success: true, data: {} };
    }
  );
  const getSetting = vi.fn(async (key: string) =>
    store.has(key)
      ? { success: true, data: store.get(key) }
      : { success: false, error: 'not found' }
  );
  return { store, setSetting, getSetting };
}

function makeManager(
  options: { failWrite?: boolean; throwOnWrite?: boolean } = {}
) {
  const ollama = makeFakeOllama();
  const settings = makeSettings(options);
  const status = new LocalAIStatusService({
    resolveModel: async () => {
      const result = await settings.getSetting('ai.model');
      return resolveOllamaModel(
        result.success ? (result.data as string) : undefined
      );
    },
    fetch: ollama.fetch as unknown as typeof globalThis.fetch,
    os: SUPPORTED_MAC,
    exists: () => true,
    env: {},
    ttlMs: 30_000,
    refreshIntervalMs: 60_000,
  });
  const manager = new AIProviderManager(
    {} as IDatabaseAccess,
    { mode: 'ollama' },
    settings as unknown as SettingsService,
    status
  );
  return { manager, ollama, settings };
}

describe('AIProviderManager.adoptFoundLocalModel (Story 91.9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves the found model and reaches ready with it', async () => {
    const { manager, settings } = makeManager();
    const before = await manager.getLocalAIStatus();
    expect(before.state).toBe('other_model_available');
    expect(before.found_model).toBe(FOUND);

    const after = await manager.adoptFoundLocalModel(FOUND);

    expect(settings.setSetting).toHaveBeenCalledTimes(1);
    expect(settings.setSetting).toHaveBeenCalledWith({
      key: 'ai.model',
      value: FOUND,
      category: 'ai',
    });
    expect(settings.store.get('ai.model')).toBe(FOUND);
    expect(after.state).toBe('ready');
    expect(after.model).toBe(FOUND);
    expect(after.found_model).toBeNull();
  });

  it('a stale pick (fresh read is not_running) writes nothing and returns the fresh status', async () => {
    const { manager, ollama, settings } = makeManager();
    await manager.getLocalAIStatus();
    ollama.setDown(true);

    const after = await manager.adoptFoundLocalModel(FOUND);

    expect(after.state).toBe('not_running');
    expect(settings.setSetting).not.toHaveBeenCalled();
  });

  it('a model other than the one found writes nothing', async () => {
    const { manager, settings } = makeManager();

    const after = await manager.adoptFoundLocalModel('mistral:7b');

    expect(after.state).toBe('other_model_available');
    expect(after.found_model).toBe(FOUND);
    expect(settings.setSetting).not.toHaveBeenCalled();
  });

  it('a failed write returns the fresh status, still other_model_available', async () => {
    const { manager, settings } = makeManager({ failWrite: true });

    const after = await manager.adoptFoundLocalModel(FOUND);

    expect(settings.setSetting).toHaveBeenCalledTimes(1);
    expect(after.state).toBe('other_model_available');
  });

  it('a write that throws returns the fresh status without a reread', async () => {
    const { manager, ollama, settings } = makeManager({ throwOnWrite: true });

    const after = await manager.adoptFoundLocalModel(FOUND);
    const tagReads = ollama.fetch.mock.calls.filter(([url]) =>
      String(url).endsWith('/api/tags')
    );

    expect(settings.setSetting).toHaveBeenCalledTimes(1);
    expect(settings.store.has('ai.model')).toBe(false);
    expect(after.state).toBe('other_model_available');
    expect(tagReads).toHaveLength(1);
  });

  it('without a settings service nothing is written', async () => {
    const ollama = makeFakeOllama();
    const status = new LocalAIStatusService({
      fetch: ollama.fetch as unknown as typeof globalThis.fetch,
      os: SUPPORTED_MAC,
      exists: () => true,
      env: {},
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    const manager = new AIProviderManager(
      {} as IDatabaseAccess,
      { mode: 'ollama' },
      undefined,
      status
    );

    const after = await manager.adoptFoundLocalModel(FOUND);

    expect(after.state).toBe('other_model_available');
  });
});
