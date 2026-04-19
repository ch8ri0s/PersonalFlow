// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PluginRegistry } from '../../../../src/plugins/core/PluginRegistry';
import type {
  IConnectorPlugin,
  IPluginContext,
  PluginSettingsAccessor,
} from '../../../../src/plugins/core/types';

function createMockPlugin(name: string): IConnectorPlugin {
  return {
    name,
    onLoad: vi.fn().mockResolvedValue(undefined),
    onUnload: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
  };
}

function createMockContext(enabledValue: unknown = true): IPluginContext {
  const settings: PluginSettingsAccessor = {
    get: vi.fn().mockResolvedValue(enabledValue),
    set: vi.fn().mockResolvedValue(undefined),
  };
  return {
    entityService: {} as IPluginContext['entityService'],
    relationshipService: {} as IPluginContext['relationshipService'],
    searchService: {} as IPluginContext['searchService'],
    transactionManager: {} as IPluginContext['transactionManager'],
    settings,
    getConnector: vi.fn(),
  };
}

describe('PluginRegistry', () => {
  let registry: PluginRegistry;

  beforeEach(() => {
    vi.clearAllMocks();
    registry = new PluginRegistry();
  });

  // -----------------------------------------------------------------------
  // register / getPlugin / listPlugins
  // -----------------------------------------------------------------------

  describe('register()', () => {
    it('stores a plugin with status registered', () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      const entry = registry.getPlugin('gmail');
      expect(entry).toBeDefined();
      expect(entry!.status).toBe('registered');
      expect(entry!.plugin).toBe(plugin);
    });

    it('overwrites an existing plugin with the same name', () => {
      const first = createMockPlugin('gmail');
      const second = createMockPlugin('gmail');
      registry.register(first);
      registry.register(second);
      expect(registry.getPlugin('gmail')!.plugin).toBe(second);
    });

    it('rejects empty plugin name', () => {
      const plugin = createMockPlugin('');
      // Override name since createMockPlugin sets it
      Object.defineProperty(plugin, 'name', { value: '' });
      expect(() => registry.register(plugin)).toThrow('Invalid plugin name');
    });

    it('rejects plugin name containing dots', () => {
      const plugin = createMockPlugin('a.b');
      Object.defineProperty(plugin, 'name', { value: 'a.b' });
      expect(() => registry.register(plugin)).toThrow('Invalid plugin name');
    });

    it('rejects plugin name containing slashes', () => {
      const plugin = createMockPlugin('../../admin');
      Object.defineProperty(plugin, 'name', { value: '../../admin' });
      expect(() => registry.register(plugin)).toThrow('Invalid plugin name');
    });

    it('rejects plugin name starting with a number', () => {
      const plugin = createMockPlugin('3gmail');
      Object.defineProperty(plugin, 'name', { value: '3gmail' });
      expect(() => registry.register(plugin)).toThrow('Invalid plugin name');
    });

    it('accepts hyphenated lowercase names', () => {
      const plugin = createMockPlugin('apple-contacts');
      registry.register(plugin);
      expect(registry.getPlugin('apple-contacts')).toBeDefined();
    });
  });

  describe('getPlugin()', () => {
    it('returns undefined for unknown plugin', () => {
      expect(registry.getPlugin('nonexistent')).toBeUndefined();
    });
  });

  describe('listPlugins()', () => {
    it('returns all registered plugins with their status', () => {
      registry.register(createMockPlugin('gmail'));
      registry.register(createMockPlugin('linkedin'));
      const list = registry.listPlugins();
      expect(list).toEqual([
        { name: 'gmail', status: 'registered' },
        { name: 'linkedin', status: 'registered' },
      ]);
    });

    it('returns empty array when no plugins registered', () => {
      expect(registry.listPlugins()).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // loadAll
  // -----------------------------------------------------------------------

  describe('loadAll()', () => {
    it('calls onLoad for enabled plugin', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      const context = createMockContext(true);
      await registry.loadAll(() => context);
      expect(plugin.onLoad).toHaveBeenCalledWith(context);
      expect(registry.getPlugin('gmail')!.status).toBe('loaded');
    });

    it('loads plugin when setting is null (default-enabled)', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      const context = createMockContext(null);
      await registry.loadAll(() => context);
      expect(plugin.onLoad).toHaveBeenCalledWith(context);
      expect(registry.getPlugin('gmail')!.status).toBe('loaded');
    });

    it('skips disabled plugin (setting is false)', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(false));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')!.status).toBe('disabled');
    });

    it('skips disabled plugin (setting is "false" string)', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext('false'));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')!.status).toBe('disabled');
    });

    it('skips disabled plugin (setting is "0" string)', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext('0'));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')!.status).toBe('disabled');
    });

    it('isolates errors — one plugin failure does not block others', async () => {
      const failing = createMockPlugin('failing');
      (failing.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('boom')
      );
      const healthy = createMockPlugin('healthy');
      registry.register(failing);
      registry.register(healthy);

      const context = createMockContext(true);
      await registry.loadAll(() => context);

      expect(registry.getPlugin('failing')!.status).toBe('error');
      expect(registry.getPlugin('healthy')!.status).toBe('loaded');
      expect(healthy.onLoad).toHaveBeenCalledWith(context);
    });

    it('isolates errors — settings.get() failure marks error, not disabled', async () => {
      const plugin = createMockPlugin('gmail');
      const healthy = createMockPlugin('healthy');
      registry.register(plugin);
      registry.register(healthy);

      const brokenCtx = createMockContext(true);
      (brokenCtx.settings.get as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('DB connection lost')
      );

      await registry.loadAll((name) =>
        name === 'gmail' ? brokenCtx : createMockContext(true)
      );

      expect(registry.getPlugin('gmail')!.status).toBe('error');
      expect(registry.getPlugin('healthy')!.status).toBe('loaded');
    });

    it('isolates errors — contextFactory failure marks error, does not abort', async () => {
      const plugin = createMockPlugin('gmail');
      const healthy = createMockPlugin('healthy');
      registry.register(plugin);
      registry.register(healthy);

      const factory = vi.fn((name: string) => {
        if (name === 'gmail') throw new Error('factory boom');
        return createMockContext(true);
      });

      await registry.loadAll(factory);

      expect(registry.getPlugin('gmail')!.status).toBe('error');
      expect(registry.getPlugin('healthy')!.status).toBe('loaded');
    });

    it('passes per-plugin context from factory', async () => {
      const gmail = createMockPlugin('gmail');
      const linkedin = createMockPlugin('linkedin');
      registry.register(gmail);
      registry.register(linkedin);

      const gmailCtx = createMockContext(true);
      const linkedinCtx = createMockContext(true);
      const factory = vi.fn((name: string) =>
        name === 'gmail' ? gmailCtx : linkedinCtx
      );

      await registry.loadAll(factory);

      expect(factory).toHaveBeenCalledWith('gmail');
      expect(factory).toHaveBeenCalledWith('linkedin');
      expect(gmail.onLoad).toHaveBeenCalledWith(gmailCtx);
      expect(linkedin.onLoad).toHaveBeenCalledWith(linkedinCtx);
    });
  });

  // -----------------------------------------------------------------------
  // unloadAll
  // -----------------------------------------------------------------------

  describe('unloadAll()', () => {
    it('calls onUnload in reverse insertion order', async () => {
      const callOrder: string[] = [];
      const gmail = createMockPlugin('gmail');
      (gmail.onUnload as ReturnType<typeof vi.fn>).mockImplementation(
        async () => {
          callOrder.push('gmail');
        }
      );
      const linkedin = createMockPlugin('linkedin');
      (linkedin.onUnload as ReturnType<typeof vi.fn>).mockImplementation(
        async () => {
          callOrder.push('linkedin');
        }
      );

      registry.register(gmail);
      registry.register(linkedin);
      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();

      expect(callOrder).toEqual(['linkedin', 'gmail']);
    });

    it('sets status to unloaded', async () => {
      registry.register(createMockPlugin('gmail'));
      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();
      expect(registry.getPlugin('gmail')!.status).toBe('unloaded');
    });

    it('only unloads plugins that were loaded', async () => {
      const loaded = createMockPlugin('loaded');
      const disabled = createMockPlugin('disabled');
      registry.register(loaded);
      registry.register(disabled);

      await registry.loadAll((name) =>
        name === 'loaded' ? createMockContext(true) : createMockContext(false)
      );
      await registry.unloadAll();

      expect(loaded.onUnload).toHaveBeenCalledTimes(1);
      expect(disabled.onUnload).not.toHaveBeenCalled();
    });

    it('error in one onUnload does not block others', async () => {
      const first = createMockPlugin('first');
      const second = createMockPlugin('second');
      (second.onUnload as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('unload error')
      );

      registry.register(first);
      registry.register(second);
      await registry.loadAll(() => createMockContext(true));

      // Should not throw
      await registry.unloadAll();

      expect(first.onUnload).toHaveBeenCalledTimes(1);
      expect(second.onUnload).toHaveBeenCalledTimes(1);
    });

    it('marks plugin as error when onUnload throws', async () => {
      const plugin = createMockPlugin('gmail');
      (plugin.onUnload as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('unload error')
      );
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();
      expect(registry.getPlugin('gmail')!.status).toBe('error');
    });
  });

  // -----------------------------------------------------------------------
  // getConnector
  // -----------------------------------------------------------------------

  describe('getConnector()', () => {
    it('returns available: true for loaded plugin', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));

      const result = registry.getConnector('gmail');
      expect(result).toEqual({ available: true, connector: plugin });
    });

    it('returns not_installed for unknown plugin', () => {
      const result = registry.getConnector('unknown');
      expect(result).toEqual({
        available: false,
        reason: 'not_installed',
      });
    });

    it('returns disabled for disabled plugin', async () => {
      registry.register(createMockPlugin('gmail'));
      await registry.loadAll(() => createMockContext(false));

      const result = registry.getConnector('gmail');
      expect(result).toEqual({ available: false, reason: 'disabled' });
    });

    it('returns error for errored plugin', async () => {
      const plugin = createMockPlugin('gmail');
      (plugin.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('fail')
      );
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));

      const result = registry.getConnector('gmail');
      expect(result).toEqual({ available: false, reason: 'error' });
    });

    it('returns not_ready for registered but not yet loaded plugin', () => {
      registry.register(createMockPlugin('gmail'));
      const result = registry.getConnector('gmail');
      expect(result).toEqual({ available: false, reason: 'not_ready' });
    });
  });

  // -----------------------------------------------------------------------
  // clear
  // -----------------------------------------------------------------------

  describe('clear()', () => {
    it('removes all plugins', async () => {
      registry.register(createMockPlugin('gmail'));
      registry.register(createMockPlugin('linkedin'));
      await registry.clear();
      expect(registry.listPlugins()).toEqual([]);
    });

    it('calls onUnload for loaded plugins before clearing', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));
      expect(registry.getPlugin('gmail')!.status).toBe('loaded');

      await registry.clear();
      expect(plugin.onUnload).toHaveBeenCalledTimes(1);
      expect(registry.listPlugins()).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // AC verification — Story 34.3
  // -----------------------------------------------------------------------

  describe('AC3: disabled plugin produces no connector access', () => {
    it('getConnector returns disabled for explicitly disabled plugin', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(false));

      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')!.status).toBe('disabled');

      const result = registry.getConnector('gmail');
      expect(result.available).toBe(false);
      expect(result).toEqual({ available: false, reason: 'disabled' });
    });

    it('disabled plugin does not appear in loaded plugins list', async () => {
      const gmail = createMockPlugin('gmail');
      const linkedin = createMockPlugin('linkedin');
      registry.register(gmail);
      registry.register(linkedin);

      await registry.loadAll((name) =>
        name === 'gmail' ? createMockContext(false) : createMockContext(true)
      );

      const loaded = registry
        .listPlugins()
        .filter((p) => p.status === 'loaded');
      expect(loaded).toEqual([{ name: 'linkedin', status: 'loaded' }]);
    });
  });

  describe('AC4: error isolation — onLoad crash does not affect others', () => {
    it('crashing plugin gets error status, healthy plugins stay loaded', async () => {
      const crashing = createMockPlugin('gmail');
      (crashing.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Test: Gmail plugin crash')
      );
      const healthy1 = createMockPlugin('linkedin');
      const healthy2 = createMockPlugin('apple-contacts');

      registry.register(crashing);
      registry.register(healthy1);
      registry.register(healthy2);

      await registry.loadAll(() => createMockContext(true));

      expect(registry.getPlugin('gmail')!.status).toBe('error');
      expect(registry.getPlugin('linkedin')!.status).toBe('loaded');
      expect(registry.getPlugin('apple-contacts')!.status).toBe('loaded');

      // getConnector reflects the error state
      expect(registry.getConnector('gmail')).toEqual({
        available: false,
        reason: 'error',
      });
      expect(registry.getConnector('linkedin').available).toBe(true);
    });

    it('error plugin is skipped during unloadAll', async () => {
      const crashing = createMockPlugin('gmail');
      (crashing.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('boom')
      );
      const healthy = createMockPlugin('linkedin');

      registry.register(crashing);
      registry.register(healthy);
      await registry.loadAll(() => createMockContext(true));

      await registry.unloadAll();

      // onUnload not called for errored plugin (never fully loaded)
      expect(crashing.onUnload).not.toHaveBeenCalled();
      expect(healthy.onUnload).toHaveBeenCalledTimes(1);
    });
  });
});
