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
}
