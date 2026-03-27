// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { PluginRegistry } from '../../../../src/plugins/core/PluginRegistry';
import type { IPlugin } from '../../../../src/plugins/core/types';
import type { ServiceContainer } from '../../../../src/mcp/types';

function createMockPlugin(overrides: Partial<IPlugin> = {}): IPlugin {
  return {
    name: 'test-plugin',
    version: '1.0.0',
    description: 'Test plugin',
    requiredServices: [],
    channels: [],
    initialize: vi.fn().mockResolvedValue(undefined),
    activate: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
    shutdown: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

const mockServices = {} as ServiceContainer;

describe('PluginRegistry', () => {
  let registry: PluginRegistry;

  beforeEach(() => {
    registry = new PluginRegistry();
  });

  describe('register', () => {
    it('registers a plugin', () => {
      const plugin = createMockPlugin();
      registry.register(plugin);

      const list = registry.list();
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('test-plugin');
      expect(list[0].status).toBe('registered');
    });

    it('throws on duplicate registration', () => {
      const plugin = createMockPlugin();
      registry.register(plugin);

      expect(() => registry.register(plugin)).toThrow(
        'Plugin "test-plugin" is already registered'
      );
    });
  });

  describe('unregister', () => {
    it('removes a registered plugin', () => {
      const plugin = createMockPlugin();
      registry.register(plugin);
      registry.unregister('test-plugin');

      expect(registry.list()).toHaveLength(0);
    });

    it('throws when unregistering an active plugin', async () => {
      const plugin = createMockPlugin();
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      expect(() => registry.unregister('test-plugin')).toThrow(
        'Cannot unregister "test-plugin" while active'
      );
    });

    it('does nothing for unknown plugin', () => {
      expect(() => registry.unregister('unknown')).not.toThrow();
    });
  });

  describe('initializeAll', () => {
    it('initializes and activates plugins', async () => {
      const plugin = createMockPlugin();
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      expect(plugin.initialize).toHaveBeenCalledWith(mockServices);
      expect(plugin.activate).toHaveBeenCalled();
      expect(registry.list()[0].status).toBe('active');
    });

    it('skips plugins with missing required services', async () => {
      const plugin = createMockPlugin({
        requiredServices: ['entityService'] as any,
      });
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      expect(plugin.initialize).not.toHaveBeenCalled();
      expect(registry.list()[0].status).toBe('error');
    });

    it('handles initialization failure gracefully', async () => {
      const plugin = createMockPlugin({
        initialize: vi.fn().mockRejectedValue(new Error('init failed')),
      });
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      expect(registry.list()[0].status).toBe('error');
    });
  });

  describe('shutdownAll', () => {
    it('shuts down active plugins in reverse order', async () => {
      const order: string[] = [];
      const pluginA = createMockPlugin({
        name: 'a',
        shutdown: vi.fn().mockImplementation(async () => {
          order.push('a');
        }),
      });
      const pluginB = createMockPlugin({
        name: 'b',
        shutdown: vi.fn().mockImplementation(async () => {
          order.push('b');
        }),
      });

      registry.register(pluginA);
      registry.register(pluginB);
      await registry.initializeAll(mockServices);
      await registry.shutdownAll();

      expect(order).toEqual(['b', 'a']);
    });

    it('handles shutdown failure gracefully', async () => {
      const plugin = createMockPlugin({
        shutdown: vi.fn().mockRejectedValue(new Error('shutdown failed')),
      });
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      await expect(registry.shutdownAll()).resolves.not.toThrow();
      expect(registry.list()[0].status).toBe('error');
    });
  });

  describe('get', () => {
    it('returns plugin by name', () => {
      const plugin = createMockPlugin();
      registry.register(plugin);

      expect(registry.get('test-plugin')).toBe(plugin);
    });

    it('returns undefined for unknown plugin', () => {
      expect(registry.get('unknown')).toBeUndefined();
    });
  });

  describe('healthCheckAll', () => {
    it('returns health for active plugins', async () => {
      const plugin = createMockPlugin();
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      const results = await registry.healthCheckAll();
      expect(results.get('test-plugin')).toEqual({ ok: true });
    });

    it('reports non-active plugins as unhealthy', async () => {
      const plugin = createMockPlugin();
      registry.register(plugin);

      const results = await registry.healthCheckAll();
      expect(results.get('test-plugin')).toEqual({
        ok: false,
        message: 'Status: registered',
      });
    });

    it('handles health check failure', async () => {
      const plugin = createMockPlugin({
        healthCheck: vi.fn().mockRejectedValue(new Error('check failed')),
      });
      registry.register(plugin);
      await registry.initializeAll(mockServices);

      const results = await registry.healthCheckAll();
      expect(results.get('test-plugin')?.ok).toBe(false);
      expect(results.get('test-plugin')?.message).toBe('check failed');
    });
  });
});
