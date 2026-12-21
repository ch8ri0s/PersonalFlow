// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../utils/logger';
import type { Plugin, PluginContext, PluginStatus } from './types';

interface PluginEntry {
  plugin: Plugin;
  status: PluginStatus;
}

/**
 * Registry for connector plugins.
 *
 * Manages plugin lifecycle (register → load → unload) with:
 * - Settings-based enable/disable per plugin
 * - A build-time hidden list (AD-31) that the `enabled` setting cannot override
 * - Error isolation — one plugin's failure never blocks another
 * - Cross-plugin discovery via getPlugin()
 */
const VALID_PLUGIN_NAME = /^[a-z][a-z0-9-]*$/;

export interface PluginRegistryOptions {
  /**
   * AD-31: plugin names that never load. Checked before the per-plugin
   * context is built and before the `enabled` setting is read, so a stored
   * `plugin.<name>.enabled=true` cannot bring a hidden plugin back. The
   * composition root passes `HIDDEN_SOURCES`.
   */
  hidden?: readonly string[];
}

export class PluginRegistry {
  private readonly plugins = new Map<string, PluginEntry>();
  private readonly hidden: ReadonlySet<string>;

  constructor(options: PluginRegistryOptions = {}) {
    this.hidden = new Set(options.hidden ?? []);
  }

  register(plugin: Plugin): void {
    if (!VALID_PLUGIN_NAME.test(plugin.name)) {
      throw new Error(
        `Invalid plugin name "${plugin.name}". Names must be lowercase alphanumeric with hyphens (e.g. "gmail", "apple-contacts").`
      );
    }
    this.plugins.set(plugin.name, { plugin, status: 'registered' });
  }

  /**
   * Load all enabled plugins.
   *
   * @param contextFactory - builds a per-plugin PluginContext (each plugin
   *   gets its own PluginSettingsAccessor with unique key prefix).
   */
  async loadAll(
    contextFactory: (pluginName: string) => PluginContext
  ): Promise<void> {
    for (const [name, entry] of this.plugins) {
      if (this.hidden.has(name)) {
        entry.status = 'hidden';
        logger.info(`Plugin "${name}" is a hidden source — not loaded`);
        continue;
      }
      try {
        const context = contextFactory(name);

        // Check enabled setting — defaults to ENABLED when no setting exists.
        // Only explicitly false/"false" disables a plugin. Null/undefined
        // (no setting configured) means the plugin loads by default.
        // If settings.get() throws (DB error), the outer catch marks
        // the plugin as 'error'.
        const enabled = await context.settings.get('enabled');
        if (enabled === false || enabled === 'false' || enabled === '0') {
          entry.status = 'disabled';
          logger.info(`Plugin "${name}" is disabled — skipping`);
          continue;
        }

        await entry.plugin.onLoad(context);
        entry.status = 'loaded';
        logger.info(`Plugin "${name}" loaded`);
      } catch (error) {
        entry.status = 'error';
        logger.error(`Plugin "${name}" failed to load`, error as Error);
      }
    }
  }

  async unloadAll(): Promise<void> {
    const entries = [...this.plugins.entries()].reverse();
    for (const [name, entry] of entries) {
      if (entry.status !== 'loaded') continue;
      try {
        await entry.plugin.onUnload();
        entry.status = 'unloaded';
        logger.info(`Plugin "${name}" unloaded`);
      } catch (error) {
        entry.status = 'error';
        logger.error(`Plugin "${name}" failed to unload`, error as Error);
      }
    }
  }

  getPlugin(
    name: string
  ): { plugin: Plugin; status: PluginStatus } | undefined {
    return this.plugins.get(name);
  }

  listPlugins(): Array<{ name: string; status: PluginStatus }> {
    return [...this.plugins.values()].map((e) => ({
      name: e.plugin.name,
      status: e.status,
    }));
  }

  async clear(): Promise<void> {
    await this.unloadAll();
    this.plugins.clear();
  }
}
