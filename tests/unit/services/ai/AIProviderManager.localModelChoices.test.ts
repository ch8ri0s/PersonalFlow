// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.10 — the Settings model picker: `AIProviderManager`
 * `getLocalModelChoices` (default, 9b at 16 GB or more, eligible installed)
 * and `setLocalModel` (writes `ai.model` once, never for the current or an
 * ineligible model).
 *
 * Runs the REAL `LocalAIStatusService` behind a fake Ollama, reading
 * `ai.model` from the same in-memory settings store the manager writes to.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { LocalAIStatusService } from '../../../../src/services/ai/LocalAIStatusService';
import {
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_DEFAULT_MODEL,
  resolveOllamaModel,
} from '../../../../src/services/ai/ollamaConfig';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { SettingsService } from '../../../../src/services/kg/SettingsService';
import { SUPPORTED_MAC } from '../../../helpers/fakeLocalAIStatus';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const GIB = 1024 ** 3;

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

interface Setup {
  memoryGb?: number;
  /** null = Ollama not running. */
  tags?: Array<{ name: string; size: number }> | null;
  tools?: string[];
  model?: string;
  failWrite?: boolean;
}

function makeManager(setup: Setup = {}) {
  const tags = setup.tags === undefined ? [] : setup.tags;
  const tools = new Set(setup.tools ?? []);
  const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
    if (tags === null) throw new TypeError('fetch failed');
    const url = String(input);
    if (url.endsWith('/api/version')) return json({ version: '9.9.9' });
    if (url.endsWith('/api/tags')) return json({ models: tags });
    if (url.endsWith('/api/show')) {
      const { model } = JSON.parse(String(init?.body ?? '{}'));
      return json({ capabilities: tools.has(model) ? ['tools'] : [] });
    }
    return new Response('not found', { status: 404 });
  });
  const store = new Map<string, unknown>();
  if (setup.model) store.set('ai.model', setup.model);
  const settings = {
    setSetting: vi.fn(async (s: { key: string; value: unknown }) => {
      if (setup.failWrite) return { success: false, error: 'locked' };
      store.set(s.key, s.value);
      return { success: true, data: {} };
    }),
    getSetting: vi.fn(async (key: string) =>
      store.has(key)
        ? { success: true, data: store.get(key) }
        : { success: false, error: 'not found' }
    ),
  };
  const memoryGb = setup.memoryGb ?? 16;
  const status = new LocalAIStatusService({
    resolveModel: async () => {
      const result = await settings.getSetting('ai.model');
      return resolveOllamaModel(
        result.success ? (result.data as string) : undefined
      );
    },
    fetch: fetch as unknown as typeof globalThis.fetch,
    // Reported memory sits just below nominal (firmware reservations).
    os: { ...SUPPORTED_MAC, totalmem: () => memoryGb * GIB - 0.1 * GIB },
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
  return { manager, settings, store };
}

describe('AIProviderManager.getLocalModelChoices (Story 91.10)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('8 GB: the default only, plus eligible installed models; never the 9b', async () => {
    const { manager } = makeManager({
      memoryGb: 8,
      tags: [
        { name: 'llama3.2:3b', size: 2e9 },
        // Fits by size and has tools, yet never offered below 16 GB.
        { name: OLLAMA_ALTERNATIVE_MODEL, size: 3e9 },
      ],
      tools: ['llama3.2:3b', OLLAMA_ALTERNATIVE_MODEL],
    });
    expect(await manager.getLocalModelChoices()).toEqual({
      current: OLLAMA_DEFAULT_MODEL,
      choices: [
        { model: OLLAMA_DEFAULT_MODEL, kind: 'default' },
        { model: 'llama3.2:3b', kind: 'installed' },
      ],
    });
  });

  it('gates the 9b at 16 GB nominal: 15 GB no, 16 GB yes', async () => {
    const at15 = await makeManager({
      memoryGb: 15,
    }).manager.getLocalModelChoices();
    expect(at15.choices.map((c) => c.kind)).toEqual(['default']);

    const at16 = await makeManager({
      memoryGb: 16,
    }).manager.getLocalModelChoices();
    expect(at16.choices).toEqual([
      { model: OLLAMA_DEFAULT_MODEL, kind: 'default' },
      { model: OLLAMA_ALTERNATIVE_MODEL, kind: 'alternative' },
    ]);
  });

  it('Ollama not running: default and 9b (16 GB) only', async () => {
    const { manager } = makeManager({ memoryGb: 16, tags: null });
    expect((await manager.getLocalModelChoices()).choices).toEqual([
      { model: OLLAMA_DEFAULT_MODEL, kind: 'default' },
      { model: OLLAMA_ALTERNATIVE_MODEL, kind: 'alternative' },
    ]);
  });

  it('never lists the default or the 9b as installed, and skips models without tools', async () => {
    const { manager } = makeManager({
      memoryGb: 32,
      tags: [
        { name: OLLAMA_DEFAULT_MODEL, size: 3.4e9 },
        { name: OLLAMA_ALTERNATIVE_MODEL, size: 6.6e9 },
        { name: 'phi:2b', size: 1.5e9 },
        { name: 'mistral:7b', size: 4e9 },
      ],
      tools: [OLLAMA_DEFAULT_MODEL, OLLAMA_ALTERNATIVE_MODEL, 'mistral:7b'],
    });
    expect((await manager.getLocalModelChoices()).choices).toEqual([
      { model: OLLAMA_DEFAULT_MODEL, kind: 'default' },
      { model: OLLAMA_ALTERNATIVE_MODEL, kind: 'alternative' },
      { model: 'mistral:7b', kind: 'installed' },
    ]);
  });

  it('reports a current ai.model that is not among the choices as current, unlisted', async () => {
    const { manager } = makeManager({ memoryGb: 8, model: 'removed:13b' });
    const result = await manager.getLocalModelChoices();
    expect(result.current).toBe('removed:13b');
    expect(result.choices.map((c) => c.model)).not.toContain('removed:13b');
  });
});

describe('AIProviderManager.setLocalModel (Story 91.10)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('saves the 9b once as ai.model and returns the status naming it', async () => {
    const { manager, settings, store } = makeManager({ memoryGb: 16 });

    const after = await manager.setLocalModel(OLLAMA_ALTERNATIVE_MODEL);

    expect(settings.setSetting).toHaveBeenCalledTimes(1);
    expect(settings.setSetting).toHaveBeenCalledWith({
      key: 'ai.model',
      value: OLLAMA_ALTERNATIVE_MODEL,
      category: 'ai',
    });
    expect(store.get('ai.model')).toBe(OLLAMA_ALTERNATIVE_MODEL);
    expect(after).toMatchObject({
      state: 'model_missing',
      model: OLLAMA_ALTERNATIVE_MODEL,
    });
  });

  it('saves an eligible installed model', async () => {
    const { manager, store } = makeManager({
      tags: [{ name: 'llama3.2:3b', size: 2e9 }],
      tools: ['llama3.2:3b'],
    });
    const after = await manager.setLocalModel('llama3.2:3b');
    expect(store.get('ai.model')).toBe('llama3.2:3b');
    expect(after).toMatchObject({ state: 'ready', model: 'llama3.2:3b' });
  });

  it('writes nothing for the current model', async () => {
    const { manager, settings } = makeManager({ memoryGb: 16 });
    const after = await manager.setLocalModel(OLLAMA_DEFAULT_MODEL);
    expect(settings.setSetting).not.toHaveBeenCalled();
    expect(after.model).toBe(OLLAMA_DEFAULT_MODEL);
  });

  it('writes nothing for a model main no longer offers (9b below 16 GB, unknown tag)', async () => {
    const { manager, settings } = makeManager({ memoryGb: 15 });
    const stale = await manager.setLocalModel(OLLAMA_ALTERNATIVE_MODEL);
    await manager.setLocalModel('unknown:1b');
    expect(settings.setSetting).not.toHaveBeenCalled();
    expect(stale.model).toBe(OLLAMA_DEFAULT_MODEL);
  });

  it('a failed write changes nothing and returns the status', async () => {
    const { manager, store } = makeManager({ memoryGb: 16, failWrite: true });
    const after = await manager.setLocalModel(OLLAMA_ALTERNATIVE_MODEL);
    expect(store.has('ai.model')).toBe(false);
    expect(after.model).toBe(OLLAMA_DEFAULT_MODEL);
  });
});
