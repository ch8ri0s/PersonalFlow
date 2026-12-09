// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createIPCEventClient } from '../../../src/renderer/src/ipc/createIPCEventClient';

// -------------------------------------------------------------------
// Test helpers
// -------------------------------------------------------------------

interface TestEvents {
  progress: { percentage: number };
  done: { result: string };
}

let mockKg = {
  invoke: vi.fn(),
  on: vi.fn().mockReturnValue(() => {}),
  off: vi.fn(),
  removeAllListeners: vi.fn(),
};

const setWindowKg = (kg: typeof mockKg | undefined) => {
  Object.defineProperty(globalThis, 'window', {
    value: kg !== undefined ? { kg } : {},
    writable: true,
    configurable: true,
  });
};

beforeEach(() => {
  mockKg = {
    invoke: vi.fn(),
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
    removeAllListeners: vi.fn(),
  };
  setWindowKg(mockKg);
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

// -------------------------------------------------------------------
// createIPCEventClient tests
// -------------------------------------------------------------------

describe('createIPCEventClient', () => {
  describe('on()', () => {
    it('returns a no-op unsubscribe function when kg is unavailable', () => {
      setWindowKg(undefined);

      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      const unsubscribe = client.on('progress', vi.fn());

      expect(typeof unsubscribe).toBe('function');
      // Should not throw when called
      expect(() => unsubscribe()).not.toThrow();
      expect(mockKg.on).not.toHaveBeenCalled();
    });

    it('calls window.kg.on with the prefixed channel when kg is available', () => {
      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      const callback = vi.fn();

      client.on('progress', callback);

      expect(mockKg.on).toHaveBeenCalledTimes(1);
      const [channel] = mockKg.on.mock.calls[0];
      expect(channel).toBe('export:progress');
    });

    it('uses the event name as channel when no prefix is configured', () => {
      const client = createIPCEventClient<TestEvents>();
      const callback = vi.fn();

      client.on('progress', callback);

      const [channel] = mockKg.on.mock.calls[0];
      expect(channel).toBe('progress');
    });

    it('returns the unsubscribe function provided by window.kg.on', () => {
      const unsubFn = vi.fn();
      mockKg.on.mockReturnValue(unsubFn);

      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      const unsubscribe = client.on('progress', vi.fn());

      expect(unsubscribe).toBe(unsubFn);
    });

    it('wraps callback to transform snake_case payload to camelCase when enabled', () => {
      const client = createIPCEventClient<{ update: { firstName: string } }>({
        channelPrefix: 'contact',
        transformToCamelCase: true,
      });
      const callback = vi.fn();

      client.on('update', callback);

      // Grab the wrapped callback that was registered
      const [, wrappedCb] = mockKg.on.mock.calls[0];
      // Simulate event arriving with snake_case keys
      wrappedCb({ first_name: 'Ada' });

      expect(callback).toHaveBeenCalledWith({ firstName: 'Ada' });
    });

    it('localAIStatusEvents delivers ai:localAIStatusChanged in the camelCase LocalAIStatus shape (Story 91.2)', async () => {
      const { localAIStatusEvents } =
        await import('../../../src/renderer/src/ipc/clients');
      const callback = vi.fn();
      localAIStatusEvents.on('localAIStatusChanged', callback);

      const [channel, wrappedCb] = mockKg.on.mock.calls[0];
      expect(channel).toBe('ai:localAIStatusChanged');
      wrappedCb({
        state: 'other_model_available',
        model: 'qwen3.5:4b-q4_K_M',
        found_model: 'llama3.1:8b',
        ollama_version: '0.40.0',
        min_version: '0.40.0',
        total_memory_gb: 16,
        memory_floor_gb: 8,
        base_url: 'http://127.0.0.1:11434',
        host_override_ignored: { value: '0.0.0.0', reason: 'not_loopback' },
        checked_at: '2026-12-08T00:00:00.000Z',
      });

      expect(callback).toHaveBeenCalledWith({
        state: 'other_model_available',
        model: 'qwen3.5:4b-q4_K_M',
        foundModel: 'llama3.1:8b',
        ollamaVersion: '0.40.0',
        minVersion: '0.40.0',
        totalMemoryGb: 16,
        memoryFloorGb: 8,
        baseUrl: 'http://127.0.0.1:11434',
        hostOverrideIgnored: { value: '0.0.0.0', reason: 'not_loopback' },
        checkedAt: '2026-12-08T00:00:00.000Z',
      });
    });

    it('passes payload through unchanged when transformToCamelCase is disabled', () => {
      const client = createIPCEventClient<{ update: { first_name: string } }>({
        channelPrefix: 'contact',
        transformToCamelCase: false,
      });
      const callback = vi.fn();

      client.on('update', callback);

      const [, wrappedCb] = mockKg.on.mock.calls[0];
      wrappedCb({ first_name: 'Ada' });

      expect(callback).toHaveBeenCalledWith({ first_name: 'Ada' });
    });
  });

  describe('off()', () => {
    it('does nothing when kg is unavailable', () => {
      setWindowKg(undefined);

      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      // Should not throw
      expect(() => client.off('progress')).not.toThrow();
    });

    it('calls window.kg.off with the prefixed channel', () => {
      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      const callback = vi.fn();

      client.off('progress', callback);

      expect(mockKg.off).toHaveBeenCalledWith('export:progress', callback);
    });

    it('calls window.kg.off without callback when none is provided', () => {
      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });

      client.off('done');

      expect(mockKg.off).toHaveBeenCalledWith('export:done', undefined);
    });

    it('uses bare event name as channel when no prefix is configured', () => {
      const client = createIPCEventClient<TestEvents>();

      client.off('progress');

      const [channel] = mockKg.off.mock.calls[0];
      expect(channel).toBe('progress');
    });
  });

  describe('removeAllListeners()', () => {
    it('does nothing when kg is unavailable', () => {
      setWindowKg(undefined);

      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });
      expect(() => client.removeAllListeners()).not.toThrow();
    });

    it('calls window.kg.removeAllListeners() with no args when called with no event', () => {
      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });

      client.removeAllListeners();

      expect(mockKg.removeAllListeners).toHaveBeenCalledTimes(1);
      expect(mockKg.removeAllListeners).toHaveBeenCalledWith();
    });

    it('calls window.kg.removeAllListeners with the prefixed channel when event provided', () => {
      const client = createIPCEventClient<TestEvents>({
        channelPrefix: 'export',
      });

      client.removeAllListeners('progress');

      expect(mockKg.removeAllListeners).toHaveBeenCalledWith('export:progress');
    });

    it('uses bare event name when no prefix is configured', () => {
      const client = createIPCEventClient<TestEvents>();

      client.removeAllListeners('done');

      expect(mockKg.removeAllListeners).toHaveBeenCalledWith('done');
    });
  });
});
