// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.2 (FR-L18): the one local AI status read, against a fake Ollama.
 *
 * Every machine fact (platform, release, arch, memory, CPU, files on disk,
 * env) is injected, so each state is reached on any test host.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  LocalAIStatusService,
  isVersionAtLeast,
  normalizeOllamaTag,
} from '../../../../src/services/ai/LocalAIStatusService';
import type {
  LocalAIOsFacts,
  LocalAIStatus,
} from '../../../../src/services/ai/LocalAIStatusService';
import {
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_MIN_VERSION,
} from '../../../../src/services/ai/ollamaConfig';

const GIB = 1024 ** 3;
const BASE = 'http://127.0.0.1:11434';

interface FakeOllama {
  /** null = not answering. Array = successive answers (last one repeats). */
  version: string | null | Array<string | null>;
  tags?: Array<{ name: string; size: number }>;
  /** Model name → capabilities reported by /api/show. */
  capabilities?: Record<string, string[]>;
}

function fakeFetch(ollama: FakeOllama) {
  let versionCalls = 0;
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === `${BASE}/api/version`) {
      const answers = Array.isArray(ollama.version)
        ? ollama.version
        : [ollama.version];
      const answer = answers[Math.min(versionCalls, answers.length - 1)];
      versionCalls++;
      if (answer === null) {
        throw Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'ECONNREFUSED' },
        });
      }
      return new Response(JSON.stringify({ version: answer }));
    }
    if (url === `${BASE}/api/tags`) {
      return new Response(JSON.stringify({ models: ollama.tags ?? [] }));
    }
    if (url === `${BASE}/api/show`) {
      const { model } = JSON.parse(String(init?.body ?? '{}'));
      const capabilities = ollama.capabilities?.[model];
      return new Response(JSON.stringify(capabilities ? { capabilities } : {}));
    }
    return new Response('{}', { status: 404 });
  });
  return fn;
}

function machine(
  overrides: Partial<Record<keyof LocalAIOsFacts, unknown>> = {}
): LocalAIOsFacts {
  const facts = {
    platform: 'darwin',
    release: '24.1.0',
    arch: 'arm64',
    totalmem: 16 * GIB,
    cpu: 'Apple M2',
    homedir: '/Users/test',
    ...overrides,
  } as Record<string, any>;
  return {
    platform: () => facts.platform,
    release: () => facts.release,
    arch: () => facts.arch,
    totalmem: () => facts.totalmem,
    cpus: () => [{ model: facts.cpu ?? facts.cpus }],
    homedir: () => facts.homedir,
  };
}

const READY_TAGS = [{ name: OLLAMA_DEFAULT_MODEL, size: 3.4e9 }];

function makeService(options: {
  ollama?: FakeOllama;
  os?: LocalAIOsFacts;
  exists?: (p: string) => boolean;
  env?: Record<string, string | undefined>;
  model?: string;
  now?: () => number;
  ttlMs?: number;
}) {
  const fetch = fakeFetch(
    options.ollama ?? { version: '9.9.9', tags: READY_TAGS }
  );
  const exists = vi.fn(options.exists ?? (() => false));
  const service = new LocalAIStatusService({
    fetch: fetch as unknown as typeof globalThis.fetch,
    exists,
    os: options.os ?? machine(),
    env: options.env ?? {},
    now: options.now,
    baseUrl: BASE,
    hostOverrideIgnored: null,
    resolveModel: async () => options.model ?? OLLAMA_DEFAULT_MODEL,
    ttlMs: options.ttlMs ?? 30_000,
    refreshIntervalMs: 60_000,
  });
  return { service, fetch, exists };
}

function urls(fetch: ReturnType<typeof fakeFetch>): string[] {
  return fetch.mock.calls.map((c) => c[0].replace(BASE, ''));
}

describe('LocalAIStatusService — the eight states', () => {
  it('ready: Ollama current and ai.model pulled, with the facts behind it', async () => {
    const { service } = makeService({});
    const status = await service.getStatus();
    expect(status).toMatchObject<Partial<LocalAIStatus>>({
      state: 'ready',
      model: OLLAMA_DEFAULT_MODEL,
      found_model: null,
      ollama_version: '9.9.9',
      min_version: OLLAMA_MIN_VERSION,
      total_memory_gb: 16,
      memory_floor_gb: 8,
      base_url: BASE,
      host_override_ignored: null,
    });
    expect(new Date(status.checked_at).toString()).not.toBe('Invalid Date');
  });

  it.each([
    ['macOS 13 (Darwin 22)', { platform: 'darwin', release: '22.6.0' }],
    ['Windows build 19044', { platform: 'win32', release: '10.0.19044' }],
    ['FreeBSD', { platform: 'freebsd', release: '14.0' }],
  ])('os_unsupported: %s, without any probe', async (_label, os) => {
    const { service, fetch } = makeService({ os: machine(os) });
    expect((await service.getStatus()).state).toBe('os_unsupported');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['macOS 14 (Darwin 23)', { platform: 'darwin', release: '23.0.0' }],
    [
      'Windows build 19045',
      { platform: 'win32', release: '10.0.19045', arch: 'x64', cpu: 'Intel' },
    ],
    ['Linux', { platform: 'linux', release: '6.8.0', arch: 'x64', cpu: 'AMD' }],
  ])('%s is supported', async (_label, os) => {
    const { service } = makeService({ os: machine(os) });
    expect((await service.getStatus()).state).toBe('ready');
  });

  it('below_memory_floor wins over a ready Ollama and sends no request', async () => {
    const { service, fetch } = makeService({
      os: machine({
        arch: 'x64',
        cpu: 'Intel(R) Core(TM) i7',
        totalmem: 8 * GIB,
      }),
    });
    const status = await service.getStatus();
    expect(status).toMatchObject({
      state: 'below_memory_floor',
      total_memory_gb: 8,
      memory_floor_gb: 16,
      ollama_version: null,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('not_running: no answer on /api/version but Ollama is on disk', async () => {
    const { service } = makeService({
      ollama: { version: null },
      exists: (p) => p === '/Applications/Ollama.app',
    });
    expect((await service.getStatus()).state).toBe('not_running');
  });

  it('not_installed: no answer and nothing on disk', async () => {
    const { service, fetch } = makeService({ ollama: { version: null } });
    expect((await service.getStatus()).state).toBe('not_installed');
    expect(urls(fetch)).toEqual(['/api/version']);
  });

  it('ollama_outdated: version below the minimum (numeric compare)', async () => {
    const { service, fetch } = makeService({
      ollama: { version: '0.9.0', tags: READY_TAGS },
    });
    const status = await service.getStatus();
    expect(status).toMatchObject({
      state: 'ollama_outdated',
      ollama_version: '0.9.0',
    });
    expect(urls(fetch)).toEqual(['/api/version']);
  });

  it('model_missing names the required tag when no usable model is installed', async () => {
    const { service } = makeService({
      ollama: {
        version: '9.9.9',
        tags: [{ name: 'tiny:1b', size: 1e9 }],
        capabilities: { 'tiny:1b': ['completion'] },
      },
    });
    expect(await service.getStatus()).toMatchObject({
      state: 'model_missing',
      model: OLLAMA_DEFAULT_MODEL,
      found_model: null,
    });
  });

  it('other_model_available names a pulled model with tools that fits', async () => {
    const { service } = makeService({
      ollama: {
        version: '9.9.9',
        tags: [{ name: 'llama3.1:8b', size: 4.9e9 }],
        capabilities: { 'llama3.1:8b': ['completion', 'tools'] },
      },
    });
    expect(await service.getStatus()).toMatchObject({
      state: 'other_model_available',
      model: OLLAMA_DEFAULT_MODEL,
      found_model: 'llama3.1:8b',
    });
  });
});

describe('LocalAIStatusService — memory floor', () => {
  it.each([
    [
      'Apple Silicon 7.9 GiB passes the 8 GB floor',
      { totalmem: 7.9 * GIB },
      'ready',
    ],
    [
      'Apple Silicon 7.0 GiB is below it',
      { totalmem: 7.0 * GIB },
      'below_memory_floor',
    ],
    [
      'Intel 15.4 GiB passes the 16 GB floor',
      { arch: 'x64', cpu: 'Intel', totalmem: 15.4 * GIB },
      'ready',
    ],
    [
      'Intel 15.0 GiB is below it',
      { arch: 'x64', cpu: 'Intel', totalmem: 15.0 * GIB },
      'below_memory_floor',
    ],
    [
      'Rosetta (x64 arch, Apple CPU) counts as Apple Silicon',
      { arch: 'x64', cpu: 'Apple M1', totalmem: 8 * GIB },
      'ready',
    ],
    [
      'Windows needs 16 GB',
      {
        platform: 'win32',
        release: '10.0.22631',
        arch: 'arm64',
        cpu: 'Snapdragon',
        totalmem: 8 * GIB,
      },
      'below_memory_floor',
    ],
  ])('%s', async (_label, os, expected) => {
    const { service } = makeService({ os: machine(os) });
    expect((await service.getStatus()).state).toBe(expected);
  });
});

describe('LocalAIStatusService — install detection', () => {
  it.each([
    [
      'macOS user Applications',
      machine(),
      {},
      '/Users/test/Applications/Ollama.app',
    ],
    ['macOS Homebrew', machine(), {}, '/opt/homebrew/bin/ollama'],
    [
      'Windows LOCALAPPDATA',
      machine({
        platform: 'win32',
        release: '10.0.22631',
        arch: 'x64',
        cpu: 'Intel',
      }),
      { LOCALAPPDATA: 'C:\\Users\\t\\AppData\\Local' },
      'C:\\Users\\t\\AppData\\Local\\Programs\\Ollama\\ollama.exe',
    ],
    [
      'Windows PATH entry',
      machine({
        platform: 'win32',
        release: '10.0.22631',
        arch: 'x64',
        cpu: 'Intel',
      }),
      { PATH: 'C:\\Windows;D:\\tools' },
      'D:\\tools\\ollama.exe',
    ],
    [
      'Windows quoted PATH entry',
      machine({
        platform: 'win32',
        release: '10.0.22631',
        arch: 'x64',
        cpu: 'Intel',
      }),
      { PATH: 'C:\\Windows;"C:\\Program Files\\Ollama"' },
      'C:\\Program Files\\Ollama\\ollama.exe',
    ],
    [
      'Linux /usr/bin',
      machine({ platform: 'linux', release: '6.8.0', arch: 'x64', cpu: 'AMD' }),
      {},
      '/usr/bin/ollama',
    ],
    [
      'Linux PATH entry',
      machine({ platform: 'linux', release: '6.8.0', arch: 'x64', cpu: 'AMD' }),
      { PATH: '/usr/bin:/home/t/.local/bin' },
      '/home/t/.local/bin/ollama',
    ],
  ])('%s → not_running', async (_label, os, env, installed) => {
    const { service } = makeService({
      ollama: { version: null },
      os,
      env,
      exists: (p) => p === installed,
    });
    expect((await service.getStatus()).state).toBe('not_running');
  });
});

describe('LocalAIStatusService — other model selection', () => {
  it('skips models too large for memory without asking /api/show', async () => {
    const { service, fetch } = makeService({
      os: machine({ totalmem: 8 * GIB }),
      ollama: {
        version: '9.9.9',
        // 9b (~6.6 GB) does not fit 8 GB: at most half of it.
        tags: [{ name: OLLAMA_ALTERNATIVE_MODEL, size: 6.6e9 }],
        capabilities: { [OLLAMA_ALTERNATIVE_MODEL]: ['tools'] },
      },
    });
    expect((await service.getStatus()).state).toBe('model_missing');
    expect(urls(fetch)).not.toContain('/api/show');
  });

  it('prefers the alternative tag, then the rest by name', async () => {
    const { service } = makeService({
      ollama: {
        version: '9.9.9',
        tags: [
          { name: 'aaa:1b', size: 1e9 },
          { name: OLLAMA_ALTERNATIVE_MODEL, size: 6.6e9 },
        ],
        capabilities: {
          'aaa:1b': ['tools'],
          [OLLAMA_ALTERNATIVE_MODEL]: ['tools'],
        },
      },
    });
    expect((await service.getStatus()).found_model).toBe(
      OLLAMA_ALTERNATIVE_MODEL
    );
  });

  it('ignores models without tools and sends at most 8 /api/show calls', async () => {
    const tags = Array.from({ length: 12 }, (_, i) => ({
      name: `m${String(i).padStart(2, '0')}:1b`,
      size: 1e9,
    }));
    const { service, fetch } = makeService({
      ollama: {
        version: '9.9.9',
        tags,
        // Only the 10th model (outside the first 8) has tools.
        capabilities: { 'm09:1b': ['tools'], 'm01:1b': ['completion'] },
      },
    });
    expect((await service.getStatus()).state).toBe('model_missing');
    expect(urls(fetch).filter((u) => u === '/api/show')).toHaveLength(8);
  });

  it('a bare tag matches <name>:latest, in ai.model and in candidates', async () => {
    const configuredBare = makeService({
      model: 'llama3',
      ollama: {
        version: '9.9.9',
        tags: [{ name: 'llama3:latest', size: 4e9 }],
      },
    });
    expect(await configuredBare.service.getStatus()).toMatchObject({
      state: 'ready',
      model: 'llama3:latest',
    });

    const installedBare = makeService({
      ollama: {
        version: '9.9.9',
        tags: [{ name: 'mistral', size: 4e9 }],
        capabilities: { 'mistral:latest': ['tools'] },
      },
    });
    expect((await installedBare.service.getStatus()).found_model).toBe(
      'mistral:latest'
    );
  });
});

describe('LocalAIStatusService — listUsableModels (Story 91.10)', () => {
  it('lists every installed model that fits and has tools, alternative first', async () => {
    const { service } = makeService({
      ollama: {
        version: '9.9.9',
        tags: [
          { name: 'zzz:1b', size: 1e9 },
          { name: 'big:70b', size: 40e9 },
          { name: 'notools:1b', size: 1e9 },
          { name: OLLAMA_ALTERNATIVE_MODEL, size: 6.6e9 },
          { name: 'aaa', size: 1e9 },
        ],
        capabilities: {
          'zzz:1b': ['tools'],
          'big:70b': ['tools'],
          'notools:1b': ['completion'],
          [OLLAMA_ALTERNATIVE_MODEL]: ['tools'],
          'aaa:latest': ['tools'],
        },
      },
    });
    expect(await service.listUsableModels()).toEqual([
      OLLAMA_ALTERNATIVE_MODEL,
      'aaa:latest',
      'zzz:1b',
    ]);
  });

  it('skips excluded tags before the 8-probe cap', async () => {
    const tags = Array.from({ length: 9 }, (_, i) => ({
      name: `m${i}:1b`,
      size: 1e9,
    }));
    const { service, fetch } = makeService({
      ollama: {
        version: '9.9.9',
        tags,
        capabilities: { 'm8:1b': ['tools'] },
      },
    });
    expect(await service.listUsableModels(['m0:1b'])).toEqual(['m8:1b']);
    expect(urls(fetch).filter((u) => u === '/api/show')).toHaveLength(8);
  });

  it('sends at most 8 /api/show calls', async () => {
    const tags = Array.from({ length: 12 }, (_, i) => ({
      name: `m${String(i).padStart(2, '0')}:1b`,
      size: 1e9,
    }));
    const capabilities = Object.fromEntries(
      tags.map((t) => [t.name, ['tools']])
    );
    const { service, fetch } = makeService({
      ollama: { version: '9.9.9', tags, capabilities },
    });
    expect(await service.listUsableModels()).toHaveLength(8);
    expect(urls(fetch).filter((u) => u === '/api/show')).toHaveLength(8);
  });

  it('is empty when Ollama does not answer', async () => {
    const refused = makeService({ ollama: { version: '9.9.9' } });
    refused.fetch.mockRejectedValue(new TypeError('fetch failed'));
    expect(await refused.service.listUsableModels()).toEqual([]);

    const erroring = makeService({ ollama: { version: '9.9.9' } });
    erroring.fetch.mockResolvedValue(new Response('{}', { status: 500 }));
    expect(await erroring.service.listUsableModels()).toEqual([]);
  });

  it('is empty with no network below the memory floor or on an old OS', async () => {
    for (const os of [
      machine({ totalmem: 4 * GIB }),
      machine({ release: '22.6.0' }),
    ]) {
      const { service, fetch } = makeService({
        os,
        ollama: {
          version: '9.9.9',
          tags: [{ name: 'aaa:1b', size: 1e9 }],
          capabilities: { 'aaa:1b': ['tools'] },
        },
      });
      expect(await service.listUsableModels()).toEqual([]);
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it('leaves the status cache and listeners untouched', async () => {
    const { service } = makeService({});
    const listener = vi.fn();
    service.onChange(listener);
    await service.listUsableModels();
    expect(service.getCachedStatus()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('LocalAIStatusService — flap guard, cache and events', () => {
  it('retries a failed /api/version once when the previous state was ready', async () => {
    const { service, fetch } = makeService({
      ollama: { version: ['9.9.9', null, '9.9.9'], tags: READY_TAGS },
    });
    expect((await service.getStatus()).state).toBe('ready');
    expect((await service.getStatus({ recheck: true })).state).toBe('ready');
    expect(urls(fetch).filter((u) => u === '/api/version')).toHaveLength(3);
  });

  it('does not retry when the previous state was not ready', async () => {
    const { service, fetch } = makeService({
      ollama: { version: [null, '9.9.9'], tags: READY_TAGS },
    });
    expect((await service.getStatus()).state).toBe('not_installed');
    expect(urls(fetch)).toEqual(['/api/version']);
  });

  it('reports not_running when the retry after ready also fails', async () => {
    const { service } = makeService({
      ollama: { version: ['9.9.9', null, null], tags: READY_TAGS },
      exists: () => true,
    });
    await service.getStatus();
    expect((await service.getStatus({ recheck: true })).state).toBe(
      'not_running'
    );
  });

  it('serves the cache within the TTL, reads again when stale, invalidated or rechecked', async () => {
    let now = 1_000;
    const { service, fetch } = makeService({ now: () => now, ttlMs: 30_000 });
    await service.getStatus();
    const afterFirst = fetch.mock.calls.length;

    await service.getStatus();
    expect(fetch.mock.calls).toHaveLength(afterFirst);

    now += 30_000;
    await service.getStatus();
    expect(fetch.mock.calls).toHaveLength(afterFirst * 2);

    service.invalidate();
    await service.getStatus();
    expect(fetch.mock.calls).toHaveLength(afterFirst * 3);

    await service.getStatus({ recheck: true });
    expect(fetch.mock.calls).toHaveLength(afterFirst * 4);
  });

  it('concurrent reads share one in-flight read', async () => {
    const { service, fetch } = makeService({});
    const [a, b, c] = await Promise.all([
      service.getStatus(),
      service.getStatus(),
      service.getStatus({ recheck: true }),
    ]);
    expect(a).toBe(b);
    expect(b).toBe(c);
    expect(urls(fetch).filter((u) => u === '/api/version')).toHaveLength(1);
  });

  it('emits a change on state change only, not on an identical re-read', async () => {
    const ollama: FakeOllama = { version: '9.9.9', tags: READY_TAGS };
    const { service } = makeService({ ollama });
    const seen: string[] = [];
    service.onChange((s) => seen.push(s.state));

    await service.getStatus();
    await service.getStatus({ recheck: true });
    ollama.tags = [];
    await service.getStatus({ recheck: true });

    expect(seen).toEqual(['ready', 'model_missing']);
  });

  it('emits when only the Ollama version changes', async () => {
    const ollama: FakeOllama = { version: '9.9.9', tags: READY_TAGS };
    const { service } = makeService({ ollama });
    const seen: Array<string | null> = [];
    service.onChange((s) => seen.push(s.ollama_version));

    await service.getStatus();
    ollama.version = '10.0.0';
    await service.getStatus({ recheck: true });

    expect(seen).toEqual(['9.9.9', '10.0.0']);
  });

  it('/api/version answers but /api/tags fails → not_running', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '9.9.9' }));
      }
      return new Response('{}', { status: 500 });
    });
    const service = new LocalAIStatusService({
      fetch: fetch as unknown as typeof globalThis.fetch,
      exists: () => false,
      os: machine(),
      env: {},
      baseUrl: BASE,
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    expect(await service.getStatus()).toMatchObject({
      state: 'not_running',
      ollama_version: '9.9.9',
    });
  });

  it('an invalidate() during an in-flight read is not lost: the next status is a new read and emits', async () => {
    // First read: ready. Then a read is in flight (version reply held) when
    // a generation failure invalidates; Ollama is down by then.
    let down = false;
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/version')) {
        if (down) throw new TypeError('fetch failed');
        return new Response(JSON.stringify({ version: '9.9.9' }));
      }
      return new Response(JSON.stringify({ models: READY_TAGS }));
    });
    let resolveGate!: () => void;
    const gate = new Promise<void>((resolve) => (resolveGate = resolve));
    let holdNext = false;
    const gatedFetch = vi.fn(async (url: string) => {
      if (holdNext && url.endsWith('/api/version')) {
        holdNext = false;
        await gate;
        return new Response(JSON.stringify({ version: '9.9.9' }));
      }
      return fetch(url);
    });
    const service = new LocalAIStatusService({
      fetch: gatedFetch as unknown as typeof globalThis.fetch,
      exists: () => true,
      os: machine(),
      env: {},
      baseUrl: BASE,
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    const seen: string[] = [];
    service.onChange((s) => seen.push(s.state));
    expect((await service.getStatus()).state).toBe('ready');

    holdNext = true;
    const inFlight = service.getStatus({ recheck: true });
    // While that read is held, generation fails: Ollama is now down.
    down = true;
    service.invalidate();
    const next = service.getStatus();
    resolveGate();

    expect((await inFlight).state).toBe('ready');
    expect((await next).state).toBe('not_running');
    expect(seen).toEqual(['ready', 'not_running']);
    // The stale read did not clear the invalidation, and the fresh one did.
    expect((await service.getStatus()).state).toBe('not_running');
  });

  it('a throwing listener does not break the read', async () => {
    const { service } = makeService({});
    service.onChange(() => {
      throw new Error('listener bug');
    });
    expect((await service.getStatus()).state).toBe('ready');
  });

  it('unsubscribe stops change events', async () => {
    const ollama: FakeOllama = { version: '9.9.9', tags: READY_TAGS };
    const { service } = makeService({ ollama });
    const listener = vi.fn();
    const off = service.onChange(listener);
    await service.getStatus();
    off();
    ollama.version = null;
    await service.getStatus({ recheck: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('a resolver failure falls back to the default tag', async () => {
    const service = new LocalAIStatusService({
      fetch: fakeFetch({
        version: '9.9.9',
        tags: READY_TAGS,
      }) as unknown as typeof globalThis.fetch,
      exists: () => false,
      os: machine(),
      env: {},
      baseUrl: BASE,
      hostOverrideIgnored: { value: '192.168.1.5', reason: 'not_loopback' },
      resolveModel: async () => {
        throw new Error('settings down');
      },
      ttlMs: 1,
      refreshIntervalMs: 1,
    });
    expect(await service.getStatus()).toMatchObject({
      state: 'ready',
      model: OLLAMA_DEFAULT_MODEL,
      host_override_ignored: { value: '192.168.1.5', reason: 'not_loopback' },
    });
  });
});

describe('LocalAIStatusService — fetch and interval', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
    vi.useRealTimers();
  });

  it('resolves globalThis.fetch at call time (network guard sees every probe)', async () => {
    const service = new LocalAIStatusService({
      exists: () => false,
      os: machine(),
      env: {},
      baseUrl: BASE,
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    const stub = fakeFetch({ version: '9.9.9', tags: READY_TAGS });
    globalThis.fetch = stub as unknown as typeof fetch;

    expect((await service.getStatus()).state).toBe('ready');
    expect(stub).toHaveBeenCalled();
    // Every probe carries a timeout signal.
    for (const call of stub.mock.calls) {
      expect(call[1]?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it('start() refreshes on its own interval (unref’d); stop() ends it', async () => {
    vi.useFakeTimers();
    const fetch = fakeFetch({ version: '9.9.9', tags: READY_TAGS });
    const service = new LocalAIStatusService({
      fetch: fetch as unknown as typeof globalThis.fetch,
      exists: () => false,
      os: machine(),
      env: {},
      baseUrl: BASE,
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    service.start();
    service.start(); // idempotent
    await vi.advanceTimersByTimeAsync(60_001);
    const afterTick = fetch.mock.calls.length;
    expect(afterTick).toBeGreaterThan(0);

    service.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetch.mock.calls).toHaveLength(afterTick);
  });
});

describe('version and tag helpers', () => {
  it.each([
    ['0.40.0', '0.40.0', true],
    ['0.40.1', '0.40.0', true],
    ['1.0.0', '0.40.0', true],
    ['0.9.0', '0.40.0', false],
    ['0.39.9', '0.40.0', false],
    ['0.40.0-rc1', '0.40.0', true],
    ['v0.41', '0.40.0', true],
  ])('%s >= %s → %s', (version, minimum, expected) => {
    expect(isVersionAtLeast(version, minimum)).toBe(expected);
  });

  it('normalizes bare tags to :latest', () => {
    expect(normalizeOllamaTag('llama3')).toBe('llama3:latest');
    expect(normalizeOllamaTag('qwen3.5:4b-q4_K_M')).toBe('qwen3.5:4b-q4_K_M');
  });
});
