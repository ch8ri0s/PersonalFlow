// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../utils/logger';
import type {
  ConnectorResult,
  IConnectorPlugin,
  IPluginContext,
  PluginStatus,
} from './types';

interface PluginEntry {
  plugin: IConnectorPlugin;
  status: PluginStatus;
}

/**
 * Registry for connector plugins.
 *
 * Manages plugin lifecycle (register → load → unload) with:
 * - Settings-based enable/disable per plugin
 * - Error isolation — one plugin's failure never blocks another
 * - Cross-plugin discovery via getConnector()
 */
const VALID_PLUGIN_NAME = /^[a-z][a-z0-9-]*$/;

export class PluginRegistry {
  private plugins = new Map<string, PluginEntry>();

  register(plugin: IConnectorPlugin): void {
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
   * @param contextFactory - builds a per-plugin IPluginContext (each plugin
   *   gets its own PluginSettingsAccessor with unique key prefix).
   */
  async loadAll(
    contextFactory: (pluginName: string) => IPluginContext
  ): Promise<void> {
    for (const [name, entry] of this.plugins) {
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
  ): { plugin: IConnectorPlugin; status: PluginStatus } | undefined {
    return this.plugins.get(name);
  }

  listPlugins(): Array<{ name: string; status: PluginStatus }> {
    return [...this.plugins.values()].map((e) => ({
      name: e.plugin.name,
      status: e.status,
    }));
  }

  getConnector(name: string): ConnectorResult {
    const entry = this.plugins.get(name);
    if (!entry) {
      return { available: false, reason: 'not_installed' };
    }
    switch (entry.status) {
      case 'loaded':
        return { available: true, connector: entry.plugin };
      case 'disabled':
        return { available: false, reason: 'disabled' };
      case 'error':
        return { available: false, reason: 'error' };
      default:
        return { available: false, reason: 'not_ready' };
    }
  }

  async clear(): Promise<void> {
    await this.unloadAll();
    this.plugins.clear();
  }
}
