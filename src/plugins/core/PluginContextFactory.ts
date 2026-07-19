// SPDX-License-Identifier: EUPL-1.2
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type {
  EntityEventPayload,
  EntityEventType,
} from '../../services/kg/EntityService.types';
import type {
  PluginContext,
  PluginEntityChange,
  PluginSettingsAccessor,
} from './types';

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
  | 'onEntityChange'
>;

/**
 * Build the `onEntityChange` fan-out (Story 53.7 AC1). The underlying
 * `EntityService.onEntityEvent` has no per-listener removal, so we subscribe
 * to it ONCE per event kind here and dispatch to a local `Set` of plugin
 * listeners; the closure `onEntityChange` returns removes exactly one listener
 * from that set, giving plugins a clean unsubscribe across load/unload cycles.
 */
function createEntityChangeFanout(
  deps: PluginContextDependencies
): CorePluginContext['onEntityChange'] {
  const listeners = new Set<(change: PluginEntityChange) => void>();

  const dispatch = (
    operation: PluginEntityChange['operation'],
    payload: EntityEventPayload
  ): void => {
    const entity = payload.entity;
    if (!entity?.id) return; // defensive — a mutation event with no entity is unusable
    const change: PluginEntityChange = {
      operation,
      entityId: entity.id,
      entityType: entity.type,
      entity,
      oldEntity: payload.oldEntity,
    };
    for (const listener of listeners) {
      try {
        listener(change);
      } catch {
        // Listener isolation: one plugin's tap error must not stall the fan-out
        // (the EntityEventEmitter already isolates its own handlers; this guards
        // the synchronous dispatch across multiple plugin subscribers).
      }
    }
  };

  // `onEntityEvent` is required on the EntityService contract, but plugin/unit
  // test doubles frequently stub a narrow surface — guard so a partial mock
  // (no emitter) yields a no-op subscription rather than throwing at wiring.
  const emitterCapable = typeof deps.entityService.onEntityEvent === 'function';
  if (emitterCapable) {
    const kinds: EntityEventType[] = ['created', 'updated', 'deleted'];
    for (const kind of kinds) {
      deps.entityService.onEntityEvent(kind, (payload: EntityEventPayload) =>
        dispatch(kind, payload)
      );
    }
  }

  return (listener) => {
    if (!emitterCapable) return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
}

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
    onEntityChange: createEntityChangeFanout(deps),
  };
}
