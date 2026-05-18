// SPDX-License-Identifier: EUPL-1.2
/**
 * Plugin Core Type Definitions
 *
 * Pure type file — ZERO implementation imports.
 * Defines the contract for Plugins (lifecycle bundles), their lifecycle,
 * and the scoped service context they receive.
 *
 * See CONTEXT.md "Extension layer" and ADR-011 for the canonical terms.
 */

import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type { IPCHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { ConnectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';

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
 * They receive services exclusively through PluginContext —
 * direct imports from src/services/ or src/repositories/ are
 * blocked by ESLint.
 */
export interface Plugin {
  readonly name: string;
  onLoad(context: PluginContext): Promise<void>;
  onUnload(): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
}

// ---------------------------------------------------------------------------
// Scoped settings accessor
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

// ---------------------------------------------------------------------------
// Host capability interfaces (composed into PluginContext below)
// ---------------------------------------------------------------------------

/**
 * OS-level secure credential storage (macOS Keychain, Windows DPAPI,
 * Linux Secret Service).
 *
 * Plugins MUST use this interface instead of importing `src/utils/keychain`
 * directly — the ESLint plugin boundary blocks that import.
 */
export interface SecureStorage {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

/**
 * OAuth redirect handler — plugins use this for OAuth flows and deep link
 * handling.
 */
export interface OAuthAccess {
  startLoopbackServer(config: { port: number; host: string }): Promise<string>;
  registerCallback(
    state: string,
    handler: (data: {
      code: string;
      state: string;
      error?: string;
      error_description?: string;
    }) => Promise<void>
  ): void;
  unregisterCallback(state: string): void;
  /** Register the LinkedIn deep-link import handler. There is one global slot. */
  registerLinkedinImportHandler(
    handler: (data: Record<string, any>) => Promise<void>
  ): void;
  /** Clear the LinkedIn deep-link import handler slot without draining pending imports. */
  clearLinkedinImportHandler(): void;
}

/**
 * HTTP route registration — plugins register/unregister route prefixes on
 * the shared server.
 */
export interface HttpServerAccess {
  getPort(): number;
  registerRoutes(
    prefix: string,
    handler: (
      req: import('node:http').IncomingMessage,
      res: import('node:http').ServerResponse,
      url: URL
    ) => boolean | void
  ): void;
  unregisterRoutes(prefix: string): void;
}

/** Electron shell & window utilities exposed to plugins. */
export interface ElectronAccess {
  openExternalUrl(url: string): Promise<void>;
  openPath(path: string): Promise<string>;
  getResourcePath(...segments: string[]): Promise<string>;
  sendToRenderer(channel: string, data: any): Promise<void>;
}

/** Secure config — read-only access to encrypted OAuth credentials. */
export interface SecureConfigAccess {
  getOAuthCredential(
    provider: string,
    key: string
  ): Promise<string | undefined>;
}

// ---------------------------------------------------------------------------
// PluginContext — the unified host-injected dependency bag
// ---------------------------------------------------------------------------

/**
 * Service context the host injects into a Plugin via `onLoad()`.
 *
 * This is the ONLY way a Plugin should access host services — direct imports
 * from `src/services/` or `src/repositories/` are blocked by ESLint.
 *
 * Carries the Knowledge Graph services, the Plugin's scoped settings
 * accessor, and the host capability primitives (OAuth, secure storage,
 * HTTP routing, IPC factory, secure config, Electron shell). See
 * CONTEXT.md "Extension layer" and ADR-011.
 *
 * Note: this interface used to be split into a cross-platform base and an
 * Electron-specific extension — collapsed in ADR-011 because the only host
 * today is Electron and the speculative split was paying a persistent cast
 * tax in every plugin.
 */
export interface PluginContext {
  // --- Knowledge Graph services ---
  readonly entityService: EntityService;
  readonly relationshipService: RelationshipService;
  readonly searchService: SearchService;
  readonly transactionManager: TransactionManager;
  readonly settings: PluginSettingsAccessor;

  // --- Host services (Electron-bound today; see ADR-011) ---
  /** IPC handler factory — plugins use this to register kg:* channels. */
  readonly ipcFactory: IPCHandlerFactory;
  /** Raw SettingsService — for OAuth config, connector settings. */
  readonly settingsService: SettingsService;
  /** AI suggestion repository — for contact suggestion CRUD. */
  readonly suggestionRepository: AISuggestionRepository;
  /** Audit log service — for privacy-compliant event logging. */
  readonly auditLogService: AuditLogService | null;
  /** Activity registry — for activity centre integration. */
  readonly activityRegistryService: ActivityRegistryService | null;
  /** Raw DB access — for skip-cache SQL queries. */
  readonly db: IDatabaseAccess | null;
  /** Connector registry — plugins register their IDataConnector here. */
  readonly connectorRegistry: ConnectorRegistry;
  /** OS keychain — secure credential storage for OAuth tokens and secrets. */
  readonly secureStorage: SecureStorage;
  /** Contact workflow service — for contact CRUD operations. */
  readonly contactWorkflowService: ContactWorkflowService;
  /** OAuth redirect handler — for OAuth flows and deep link handling. */
  readonly oauth: OAuthAccess;
  /** HTTP server — register/unregister route prefixes on the shared server. */
  readonly httpServer: HttpServerAccess;
  /** Electron shell & window utilities. */
  readonly electron: ElectronAccess;
  /** Secure config — read-only access to encrypted OAuth credentials. */
  readonly secureConfig: SecureConfigAccess;
}

// ---------------------------------------------------------------------------
// Plugin capability interfaces
// ---------------------------------------------------------------------------

/**
 * Plugin that exposes a scan service for workflow retry (reinvokeWorkflow).
 * Cast `connector` to this when the plugin is known to support scanning.
 */
export interface IScanCapablePlugin extends Plugin {
  readonly scanService: { startScan(): Promise<unknown> } | null;
}
