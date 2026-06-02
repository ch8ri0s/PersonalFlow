// SPDX-License-Identifier: EUPL-1.2
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type { PluginContext, PluginSettingsAccessor } from './types';

export interface PluginContextDependencies {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  settingsService: SettingsService;
  transactionManager: TransactionManager;
}

/**
 * The Knowledge-Graph slice of PluginContext that this factory produces.
 * Host wiring (integration-services.ts) adds the remaining Electron-bound
 * fields to compose the full PluginContext that plugins actually receive.
 */
export type CorePluginContext = Pick<
  PluginContext,
  | 'entityService'
  | 'relationshipService'
  | 'searchService'
  | 'transactionManager'
  | 'settings'
>;

/**
 * Build the Knowledge-Graph + scoped-settings slice of PluginContext for one Plugin.
 *
 * The settings accessor auto-prefixes all keys with `plugin.{pluginName}.`
 * so plugins use simple keys like `enabled`, `lastSyncDate`.
 */
export function createPluginContext(
  pluginName: string,
  deps: PluginContextDependencies
): CorePluginContext {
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
  };
}
