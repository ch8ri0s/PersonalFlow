// SPDX-License-Identifier: EUPL-1.2
/**
 * Extended plugin context for Electron connector plugins.
 *
 * Augments the base IPluginContext with Electron-specific services that
 * connector plugins (Gmail, LinkedIn, Apple Contacts) need but that are
 * not part of the cross-platform plugin contract.
 *
 * This file lives in src/plugins/core/ (exempt from the ESLint plugin
 * boundary) because it defines shared plugin infrastructure.
 */
import type { IPluginContext } from './types';
import type { IPCHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { ConnectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';

/**
 * OS-level secure credential storage (macOS Keychain, Windows DPAPI, Linux Secret Service).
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
 * OAuth redirect handler — plugins use this for OAuth flows and deep link handling.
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
 * HTTP route registration — plugins register/unregister route prefixes on the shared server.
 */
export interface HttpServerAccess {
  getPort(): number;
  registerRoutes(
    prefix: string,
    handler: (
      req: import('http').IncomingMessage,
      res: import('http').ServerResponse,
      url: URL
    ) => boolean | void
  ): void;
  unregisterRoutes(prefix: string): void;
}

/**
 * Electron shell & window utilities exposed to plugins.
 */
export interface ElectronAccess {
  openExternalUrl(url: string): Promise<void>;
  openPath(path: string): Promise<string>;
  getResourcePath(...segments: string[]): Promise<string>;
  sendToRenderer(channel: string, data: any): Promise<void>;
}

/**
 * Secure config — read-only access to encrypted OAuth credentials.
 */
export interface SecureConfigAccess {
  getOAuthCredential(
    provider: string,
    key: string
  ): Promise<string | undefined>;
}

/**
 * Extended context passed to Electron connector plugins.
 *
 * Plugins that integrate tightly with Electron (IPC, OS keychains, audit
 * logs, activity centre) receive this instead of the bare IPluginContext.
 */
export interface ElectronConnectorContext extends IPluginContext {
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
