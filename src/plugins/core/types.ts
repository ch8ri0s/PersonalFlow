// SPDX-License-Identifier: EUPL-1.2
/**
 * Plugin Core Type Definitions
 *
 * Pure type file — ZERO implementation imports.
 * Defines the contract for connector plugins, their lifecycle,
 * and the scoped service context they receive.
 */

import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { TransactionManager } from '../../services/kg/TransactionManager';

// ---------------------------------------------------------------------------
// Plugin lifecycle
// ---------------------------------------------------------------------------

/** Status of a plugin in the registry. */
export type PluginStatus =
  | 'registered'
  | 'loaded'
  | 'error'
  | 'disabled'
  | 'unloaded';

/**
 * Core interface for connector plugins.
 *
 * Plugins implement this to participate in the plugin lifecycle.
 * They receive services exclusively through IPluginContext —
 * direct imports from src/services/ or src/repositories/ are
 * blocked by ESLint.
 */
export interface IConnectorPlugin {
  readonly name: string;
  onLoad(context: IPluginContext): Promise<void>;
  onUnload(): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
}

// ---------------------------------------------------------------------------
// Plugin context (scoped service access)
// ---------------------------------------------------------------------------

/**
 * Scoped settings accessor for a single plugin.
 *
 * Auto-prefixes all keys with `plugin.{pluginName}.` so plugins
 * use simple keys like `enabled`, `lastSyncDate`.
 */
export interface PluginSettingsAccessor {
  get(key: string): Promise<unknown>;
  set(key: string, value: string): Promise<void>;
}

/**
 * Service context injected into plugins via `onLoad()`.
 *
 * This is the ONLY way plugins should access core services.
 */
export interface IPluginContext {
  readonly entityService: EntityService;
  readonly relationshipService: RelationshipService;
  readonly searchService: SearchService;
  readonly transactionManager: TransactionManager;
  readonly settings: PluginSettingsAccessor;
  getConnector(name: string): ConnectorResult;
}

// ---------------------------------------------------------------------------
// Plugin capability interfaces
// ---------------------------------------------------------------------------

/**
 * Plugin that exposes a scan service for workflow retry (reinvokeWorkflow).
 * Cast `connector` to this when the plugin is known to support scanning.
 */
export interface IScanCapablePlugin extends IConnectorPlugin {
  readonly scanService: { startScan(): Promise<unknown> } | null;
}

// ---------------------------------------------------------------------------
// Cross-plugin discovery
// ---------------------------------------------------------------------------

/** Result of looking up another plugin by name. */
export type ConnectorResult =
  | { available: true; connector: IConnectorPlugin }
  | {
      available: false;
      reason: 'not_installed' | 'disabled' | 'not_ready' | 'error';
    };
