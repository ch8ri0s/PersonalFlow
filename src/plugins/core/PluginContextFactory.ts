// SPDX-License-Identifier: EUPL-1.2
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type { PluginRegistry } from './PluginRegistry';
import type { IPluginContext, PluginSettingsAccessor } from './types';

export interface PluginContextDependencies {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  settingsService: SettingsService;
  transactionManager: TransactionManager;
}

/**
 * Build a scoped IPluginContext for a single plugin.
 *
 * The settings accessor auto-prefixes all keys with `plugin.{pluginName}.`
 * so plugins use simple keys like `enabled`, `lastSyncDate`.
 */
export function createPluginContext(
  pluginName: string,
  deps: PluginContextDependencies,
  registry: PluginRegistry
): IPluginContext {
  const prefix = `plugin.${pluginName}.`;

  const settings: PluginSettingsAccessor = {
    async get(key: string): Promise<unknown> {
      const prefixedKey = `${prefix}${key}`;
      const result = await deps.settingsService.getSetting(prefixedKey);
      if (result.success) return result.data ?? null;
      // getSetting returns { success: true, data: null } for missing keys,
      // so a failure here means an actual backend error — propagate it so
      // the registry marks the plugin as 'error' instead of silently disabling.
      throw new Error(
        `Failed to read plugin setting "${prefixedKey}": ${result.error}`
      );
    },
    async set(key: string, value: string): Promise<void> {
      const prefixedKey = `${prefix}${key}`;
      const result = await deps.settingsService.setSetting({
        key: prefixedKey,
        value,
      });
      if (!result.success) {
        throw new Error(
          `Failed to write plugin setting "${prefixedKey}": ${result.error}`
        );
      }
    },
  };

  return {
    entityService: deps.entityService,
    relationshipService: deps.relationshipService,
    searchService: deps.searchService,
    transactionManager: deps.transactionManager,
    settings,
    getConnector: (name: string) => registry.getConnector(name),
  };
}
