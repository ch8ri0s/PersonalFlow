// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { PluginRegistry } from '../../../../src/plugins/core/PluginRegistry';
import type {
  Plugin,
  PluginContext,
  PluginSettingsAccessor,
} from '../../../../src/plugins/core/types';

function createMockPlugin(name: string): Plugin {
  return {
    name,
    onLoad: vi.fn().mockResolvedValue(undefined),
    onUnload: vi.fn().mockResolvedValue(undefined),
    healthCheck: vi.fn().mockResolvedValue({ ok: true }),
  };
}

function createMockContext(enabledValue: unknown = true): PluginContext {
  const settings: PluginSettingsAccessor = {
    get: vi.fn().mockResolvedValue(enabledValue),
    set: vi.fn().mockResolvedValue(undefined),
  };
  return {
    entityService: {} as PluginContext['entityService'],
    relationshipService: {} as PluginContext['relationshipService'],
    searchService: {} as PluginContext['searchService'],
    transactionManager: {} as PluginContext['transactionManager'],
    settings,
  } as PluginContext;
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
      expect(entry?.plugin).toBe(plugin);
      expect(entry?.status).toBe('registered');
    });

    it('rejects invalid plugin names', () => {
      expect(() =>
        registry.register({
          ...createMockPlugin(''),
          name: '',
        })
      ).toThrow(/Invalid plugin name/);
      expect(() =>
        registry.register({
          ...createMockPlugin('123-gmail'),
          name: '123-gmail',
        })
      ).toThrow(/Invalid plugin name/);
      expect(() =>
        registry.register({
          ...createMockPlugin('Gmail'),
          name: 'Gmail',
        })
      ).toThrow(/Invalid plugin name/);
      expect(() =>
        registry.register({
          ...createMockPlugin('gmail_v2'),
          name: 'gmail_v2',
        })
      ).toThrow(/Invalid plugin name/);
    });

    it('accepts valid plugin names', () => {
      expect(() => registry.register(createMockPlugin('gmail'))).not.toThrow();
      expect(() =>
        registry.register(createMockPlugin('apple-contacts'))
      ).not.toThrow();
      expect(() =>
        registry.register(createMockPlugin('a-b-c-1'))
      ).not.toThrow();
    });

    it('overwrites existing plugin with same name', () => {
      const plugin1 = createMockPlugin('gmail');
      const plugin2 = createMockPlugin('gmail');
      registry.register(plugin1);
      registry.register(plugin2);
      expect(registry.getPlugin('gmail')?.plugin).toBe(plugin2);
    });
  });

  describe('getPlugin()', () => {
    it('returns undefined for unknown plugin', () => {
      expect(registry.getPlugin('unknown')).toBeUndefined();
    });

    it('returns plugin entry for registered plugin', () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      const entry = registry.getPlugin('gmail');
      expect(entry).toBeDefined();
      expect(entry?.plugin).toBe(plugin);
    });
  });

  describe('listPlugins()', () => {
    it('returns empty array initially', () => {
      expect(registry.listPlugins()).toEqual([]);
    });

    it('returns all registered plugins with their statuses', () => {
      registry.register(createMockPlugin('gmail'));
      registry.register(createMockPlugin('linkedin'));
      expect(registry.listPlugins()).toEqual([
        { name: 'gmail', status: 'registered' },
        { name: 'linkedin', status: 'registered' },
      ]);
    });
  });

  // -----------------------------------------------------------------------
  // loadAll
  // -----------------------------------------------------------------------

  describe('loadAll() with a hidden list (Story 89.1, AD-31)', () => {
    it('never loads a hidden plugin, even with plugin.<name>.enabled=true stored', async () => {
      const hiddenRegistry = new PluginRegistry({ hidden: ['gmail'] });
      const gmail = createMockPlugin('gmail');
      const apple = createMockPlugin('apple-contacts');
      hiddenRegistry.register(gmail);
      hiddenRegistry.register(apple);
      const contexts = new Map<string, PluginContext>();
      const contextFactory = vi.fn((name: string) => {
        const ctx = createMockContext(true);
        contexts.set(name, ctx);
        return ctx;
      });

      await hiddenRegistry.loadAll(contextFactory);

      expect(gmail.onLoad).not.toHaveBeenCalled();
      expect(hiddenRegistry.getPlugin('gmail')?.status).toBe('hidden');
      // No context is built and no setting read for a hidden plugin.
      expect(contextFactory).not.toHaveBeenCalledWith('gmail');
      expect(contexts.has('gmail')).toBe(false);
      expect(apple.onLoad).toHaveBeenCalledTimes(1);
      expect(hiddenRegistry.getPlugin('apple-contacts')?.status).toBe('loaded');
    });

    it('does not unload a hidden plugin it never loaded', async () => {
      const hiddenRegistry = new PluginRegistry({ hidden: ['gmail'] });
      const gmail = createMockPlugin('gmail');
      hiddenRegistry.register(gmail);
      await hiddenRegistry.loadAll(() => createMockContext(true));
      await hiddenRegistry.unloadAll();
      expect(gmail.onUnload).not.toHaveBeenCalled();
      expect(hiddenRegistry.getPlugin('gmail')?.status).toBe('hidden');
    });

    it('loads every plugin when no hidden list is given', async () => {
      const gmail = createMockPlugin('gmail');
      registry.register(gmail);
      await registry.loadAll(() => createMockContext(true));
      expect(gmail.onLoad).toHaveBeenCalledTimes(1);
    });
  });

  describe('loadAll()', () => {
    it('loads a plugin when enabled setting is true', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));
      expect(plugin.onLoad).toHaveBeenCalledTimes(1);
      expect(registry.getPlugin('gmail')?.status).toBe('loaded');
    });

    it('loads a plugin when enabled setting is null (default ENABLED)', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(null));
      expect(plugin.onLoad).toHaveBeenCalledTimes(1);
      expect(registry.getPlugin('gmail')?.status).toBe('loaded');
    });

    it('skips loading when enabled setting is false', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(false));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')?.status).toBe('disabled');
    });

    it('skips loading when enabled setting is "false" string', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext('false'));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')?.status).toBe('disabled');
    });

    it('skips loading when enabled setting is "0"', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext('0'));
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')?.status).toBe('disabled');
    });

    it('marks plugin as error if onLoad throws', async () => {
      const plugin = createMockPlugin('gmail');
      (plugin.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('boom')
      );
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));
      expect(registry.getPlugin('gmail')?.status).toBe('error');
    });

    it('marks plugin as error if settings.get throws', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => {
        const ctx = createMockContext(true);
        (ctx.settings.get as ReturnType<typeof vi.fn>).mockRejectedValue(
          new Error('db failed')
        );
        return ctx;
      });
      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')?.status).toBe('error');
    });
  });

  // -----------------------------------------------------------------------
  // unloadAll
  // -----------------------------------------------------------------------

  describe('unloadAll()', () => {
    it('unloads loaded plugins in reverse order', async () => {
      const order: string[] = [];
      const gmail = createMockPlugin('gmail');
      const linkedin = createMockPlugin('linkedin');
      (gmail.onUnload as ReturnType<typeof vi.fn>).mockImplementation(
        async () => {
          order.push('gmail');
        }
      );
      (linkedin.onUnload as ReturnType<typeof vi.fn>).mockImplementation(
        async () => {
          order.push('linkedin');
        }
      );
      registry.register(gmail);
      registry.register(linkedin);
      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();
      expect(order).toEqual(['linkedin', 'gmail']);
    });

    it('skips plugins not in loaded state', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.unloadAll();
      expect(plugin.onUnload).not.toHaveBeenCalled();
    });

    it('marks plugin as error if onUnload throws', async () => {
      const plugin = createMockPlugin('gmail');
      (plugin.onUnload as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('boom')
      );
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();
      expect(registry.getPlugin('gmail')?.status).toBe('error');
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
      expect(registry.getPlugin('gmail')?.status).toBe('loaded');

      await registry.clear();
      expect(plugin.onUnload).toHaveBeenCalledTimes(1);
      expect(registry.listPlugins()).toEqual([]);
    });
  });

  // -----------------------------------------------------------------------
  // AC verification — Story 34.3
  // -----------------------------------------------------------------------

  describe('AC3: disabled plugin produces no connector access', () => {
    it('disabled plugin is never loaded and its lifecycle status reflects that', async () => {
      const plugin = createMockPlugin('gmail');
      registry.register(plugin);
      await registry.loadAll(() => createMockContext(false));

      expect(plugin.onLoad).not.toHaveBeenCalled();
      expect(registry.getPlugin('gmail')?.status).toBe('disabled');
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

      expect(registry.getPlugin('gmail')?.status).toBe('error');
      expect(registry.getPlugin('linkedin')?.status).toBe('loaded');
      expect(registry.getPlugin('apple-contacts')?.status).toBe('loaded');
    });

    it('error plugin is skipped during unloadAll', async () => {
      const crashing = createMockPlugin('gmail');
      (crashing.onLoad as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Test: Gmail plugin crash')
      );
      const healthy = createMockPlugin('linkedin');
      registry.register(crashing);
      registry.register(healthy);

      await registry.loadAll(() => createMockContext(true));
      await registry.unloadAll();

      expect(crashing.onUnload).not.toHaveBeenCalled();
      expect(healthy.onUnload).toHaveBeenCalledTimes(1);
    });
  });
});
