// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.2: `OLLAMA_HOST` is honoured only when it is a loopback address,
 * read once at module load; anything else keeps the default base URL and
 * says why.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  OLLAMA_DEFAULT_BASE_URL,
  resolveOllamaBaseUrl,
} from '../../../../src/services/ai/ollamaConfig';

describe('resolveOllamaBaseUrl', () => {
  it.each([
    [undefined, OLLAMA_DEFAULT_BASE_URL],
    ['', OLLAMA_DEFAULT_BASE_URL],
    ['localhost', 'http://localhost:11434'],
    ['127.0.0.1', 'http://127.0.0.1:11434'],
    ['127.0.0.1:12345', 'http://127.0.0.1:12345'],
    ['localhost:8080', 'http://localhost:8080'],
    ['::1', 'http://[::1]:11434'],
    ['[::1]', 'http://[::1]:11434'],
    ['[::1]:9000', 'http://[::1]:9000'],
    ['http://127.0.0.1:11500', 'http://127.0.0.1:11500'],
    ['http://localhost', 'http://localhost:11434'],
    ['HTTP://LOCALHOST:1/', 'http://localhost:1'],
    ['  127.0.0.1  ', 'http://127.0.0.1:11434'],
  ])('%j → %s', (value, expected) => {
    expect(resolveOllamaBaseUrl({ OLLAMA_HOST: value })).toEqual({
      base_url: expected,
      host_override_ignored: null,
    });
  });

  it.each([
    ['192.168.1.5', 'not_loopback'],
    ['0.0.0.0', 'not_loopback'],
    ['0.0.0.0:11434', 'not_loopback'],
    ['ollama.example.com', 'not_loopback'],
    ['https://127.0.0.1:11434', 'unsupported_scheme'],
    ['ftp://localhost', 'unsupported_scheme'],
    ['127.0.0.1:11434/api', 'has_path'],
    ['http://localhost/ollama', 'has_path'],
    ['127.0.0.1:abc', 'invalid_port'],
    ['127.0.0.1:70000', 'invalid_port'],
    ['127.0.0.1:0', 'invalid_port'],
    ['[::1', 'unparseable'],
  ])('%j is ignored (%s)', (value, reason) => {
    expect(resolveOllamaBaseUrl({ OLLAMA_HOST: value })).toEqual({
      base_url: OLLAMA_DEFAULT_BASE_URL,
      host_override_ignored: { value: value.trim(), reason },
    });
  });
});

describe('OLLAMA_HOST at module load', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('a LAN address keeps the default URL and every status says why', async () => {
    vi.stubEnv('OLLAMA_HOST', '192.168.1.5');
    vi.resetModules();
    const config = await import('../../../../src/services/ai/ollamaConfig');
    expect(config.OLLAMA_BASE_URL).toBe('http://127.0.0.1:11434');
    expect(config.OLLAMA_HOST_IGNORED).toEqual({
      value: '192.168.1.5',
      reason: 'not_loopback',
    });

    const { LocalAIStatusService } =
      await import('../../../../src/services/ai/LocalAIStatusService');
    const status = await new LocalAIStatusService({
      os: {
        platform: () => 'darwin',
        release: () => '22.0.0', // unsupported: no probe needed
        arch: () => 'arm64',
        totalmem: () => 16 * 1024 ** 3,
        cpus: () => [{ model: 'Apple M2' }],
        homedir: () => '/Users/t',
      },
      ttlMs: 1,
      refreshIntervalMs: 1,
    }).getStatus();
    expect(status.base_url).toBe('http://127.0.0.1:11434');
    expect(status.host_override_ignored?.reason).toBe('not_loopback');
  });

  it('a loopback override becomes the base URL', async () => {
    vi.stubEnv('OLLAMA_HOST', '[::1]:11500');
    vi.resetModules();
    const config = await import('../../../../src/services/ai/ollamaConfig');
    expect(config.OLLAMA_BASE_URL).toBe('http://[::1]:11500');
    expect(config.OLLAMA_HOST_IGNORED).toBeNull();
  });
});
