// SPDX-License-Identifier: EUPL-1.2
/**
 * Test helper (Story 91.2): an in-memory local AI status reader for
 * `AIProviderManager`, so manager-level tests set the status directly
 * instead of depending on the host's OS, memory and a fake Ollama.
 */
import { vi } from 'vitest';
import type { LocalAIStatusReader } from '../../src/services/ai/AIProviderManager';
import { LocalAIStatusService } from '../../src/services/ai/LocalAIStatusService';
import type {
  LocalAIOsFacts,
  LocalAIState,
  LocalAIStatus,
  LocalAIStatusListener,
} from '../../src/services/ai/LocalAIStatusService';

/** A supported 16 GB Apple Silicon Mac, whatever machine runs the tests. */
export const SUPPORTED_MAC: LocalAIOsFacts = {
  platform: () => 'darwin',
  release: () => '24.0.0',
  arch: () => 'arm64',
  totalmem: () => 16 * 1024 ** 3,
  cpus: () => [{ model: 'Apple M2' }],
  homedir: () => '/Users/test',
};

/**
 * A REAL status read whose machine facts are fixed (supported Mac, Ollama
 * on disk) and whose probes go through `globalThis.fetch` — pair it with
 * `installOllamaFetchStub` to drive the whole chain against a fake Ollama.
 */
export function createMachineIndependentStatus(): LocalAIStatusService {
  return new LocalAIStatusService({
    os: SUPPORTED_MAC,
    exists: () => true,
    env: {},
    ttlMs: 30_000,
    refreshIntervalMs: 60_000,
  });
}

export interface FakeLocalAIStatus extends LocalAIStatusReader {
  getStatus: ReturnType<typeof vi.fn<LocalAIStatusReader['getStatus']>>;
  invalidate: ReturnType<typeof vi.fn<() => void>>;
  listUsableModels: ReturnType<
    typeof vi.fn<LocalAIStatusReader['listUsableModels']>
  >;
  setState(state: LocalAIState): void;
}

export function makeLocalAIStatus(
  state: LocalAIState,
  overrides: Partial<LocalAIStatus> = {}
): LocalAIStatus {
  return {
    state,
    model: 'qwen3.5:4b-q4_K_M',
    found_model: null,
    ollama_version: state === 'ready' ? '0.40.0' : null,
    min_version: '0.40.0',
    total_memory_gb: 16,
    memory_floor_gb: 8,
    base_url: 'http://127.0.0.1:11434',
    host_override_ignored: null,
    checked_at: '2026-12-08T00:00:00.000Z',
    ...overrides,
  };
}

export function createFakeLocalAIStatus(
  initial: LocalAIState = 'ready'
): FakeLocalAIStatus {
  let current = makeLocalAIStatus(initial);
  const listeners = new Set<LocalAIStatusListener>();
  return {
    getStatus: vi.fn(async () => current),
    getCachedStatus: vi.fn(() => current),
    invalidate: vi.fn(),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    listUsableModels: vi.fn(async () => []),
    start: vi.fn(),
    stop: vi.fn(),
    setState(state) {
      current = makeLocalAIStatus(state);
      for (const listener of listeners) listener(current);
    },
  };
}
