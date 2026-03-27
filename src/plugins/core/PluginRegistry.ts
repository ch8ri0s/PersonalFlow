// SPDX-License-Identifier: EUPL-1.2
/**
 * PluginRegistry — central registry for all PersonalFLOW plugins.
 *
 * Manages plugin lifecycle: registration → initialization → activation → shutdown.
 * Validates service dependencies before initialization.
 */

import { logger } from '../../utils/logger';
import type { ServiceContainer, ServiceKey } from '../../mcp/types';
import type { IPlugin, PluginMetadata, PluginStatus } from './types';

interface PluginEntry {
  plugin: IPlugin;
  status: PluginStatus;
}

export class PluginRegistry {
  private plugins = new Map<string, PluginEntry>();

  /** Register a plugin. Does NOT initialize it. */
  register(plugin: IPlugin): void {
    if (this.plugins.has(plugin.name)) {
      throw new Error(`Plugin "${plugin.name}" is already registered`);
    }
    this.plugins.set(plugin.name, { plugin, status: 'registered' });
  }

  /** Unregister a plugin (must be shut down first). */
  unregister(name: string): void {
    const entry = this.plugins.get(name);
    if (!entry) return;
    if (entry.status === 'active' || entry.status === 'initializing') {
      throw new Error(
        `Cannot unregister "${name}" while ${entry.status}. Call shutdown() first.`
      );
    }
    this.plugins.delete(name);
  }

  /**
   * Initialize and activate all registered plugins.
   * Skips plugins whose required services are not available.
   */
  async initializeAll(services: ServiceContainer): Promise<void> {
    const available = new Set(Object.keys(services) as ServiceKey[]);

    for (const [name, entry] of this.plugins) {
      const missing = entry.plugin.requiredServices.filter(
        (k) => !available.has(k)
      );

      if (missing.length > 0) {
        logger.warn(
          `[PluginRegistry] Skipping "${name}" — missing services: ${missing.join(', ')}`
        );
        entry.status = 'error';
        continue;
      }

      try {
        entry.status = 'initializing';
        await entry.plugin.initialize(services);
        await entry.plugin.activate();
        entry.status = 'active';
      } catch (err) {
        logger.error(`[PluginRegistry] Failed to initialize "${name}":`, err);
        entry.status = 'error';
      }
    }
  }

  /** Shut down all active plugins (reverse registration order). */
  async shutdownAll(): Promise<void> {
    const entries = [...this.plugins.entries()].reverse();
    for (const [name, entry] of entries) {
      if (entry.status !== 'active') continue;
      try {
        await entry.plugin.shutdown();
        entry.status = 'shutdown';
      } catch (err) {
        logger.error(`[PluginRegistry] Error shutting down "${name}":`, err);
        entry.status = 'error';
      }
    }
  }

  /** Get a plugin by name. */
  get(name: string): IPlugin | undefined {
    return this.plugins.get(name)?.plugin;
  }

  /** Get metadata for all registered plugins. */
  list(): PluginMetadata[] {
    return [...this.plugins.values()].map(({ plugin, status }) => ({
      name: plugin.name,
      version: plugin.version,
      description: plugin.description,
      requiredServices: plugin.requiredServices,
      channels: plugin.channels,
      status,
    }));
  }

  /** Run health checks on all active plugins. */
  async healthCheckAll(): Promise<
    Map<string, { ok: boolean; message?: string }>
  > {
    const results = new Map<string, { ok: boolean; message?: string }>();
    for (const [name, entry] of this.plugins) {
      if (entry.status !== 'active') {
        results.set(name, { ok: false, message: `Status: ${entry.status}` });
        continue;
      }
      try {
        results.set(name, await entry.plugin.healthCheck());
      } catch (err) {
        results.set(name, {
          ok: false,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  }
}
