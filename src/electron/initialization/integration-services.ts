// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Services Initialization
 * Gmail, LinkedIn, Opik, PostHog, Apple Contacts
 */

import { logger } from '../../utils/logger';
// IDatabaseAccess was removed — callers pass MainDatabaseService but some
// constructors expect the legacy DatabaseService stub. Use a duck-typed
// alias so both satisfy the parameter without importing either concrete class.

type IDatabaseAccess = any;
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';

import { OpikService } from '../../services/kg/integrations/OpikService';
import { PostHogService } from '../../services/kg/integrations/PostHogService';
import { AppleContactsSyncService } from '../../services/kg/integrations/AppleContactsSyncService';
import { MacContactsChangeDetector } from '../../services/kg/integrations/MacContactsChangeDetector';
import { MacContactsChangeService } from '../../services/kg/integrations/MacContactsChangeService';
import { WriteBackQueueService } from '../../services/kg/integrations/WriteBackQueueService';
import { ConflictDetectionService } from '../../services/kg/integrations/ConflictDetectionService';
import { ChangeQueueRepository } from '../../repositories/ChangeQueueRepository';
import { WriteBackQueueRepository } from '../../repositories/WriteBackQueueRepository';
import { AppleSyncStateRepository } from '../../repositories/AppleSyncStateRepository';
import { NavigationTrackingService } from '../../services/kg/NavigationTrackingService';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { PlatformChecker } from '../../utils/PlatformChecker';
import { NetworkStatusService } from '../../services/NetworkStatusService';
import { OfflineQueueService } from '../../services/OfflineQueueService';
import { AppleContactsAutoSyncScheduler } from '../../services/kg/integrations/AppleContactsAutoSyncScheduler';
import { PluginRegistry } from '../../plugins/core/PluginRegistry';
import { createPluginContext } from '../../plugins/core/PluginContextFactory';
import { GmailPlugin } from '../../plugins/gmail/index';
import { LinkedInPlugin } from '../../plugins/linkedin/index';
import { connectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import { ipcHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import { getSharedAuditLogService } from '../../electron/handlers/migrated/privacyHandlers';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { ElectronConnectorContext } from '../../plugins/core/ElectronConnectorContext';
import keychain from '../../utils/keychain';
import { OAuthRedirectHandler } from '../oauth/OAuthRedirectHandler';
import { SecureConfigService } from '../../services/kg/SecureConfigService';
import {
  getOAuthCallbackPort,
  registerRouteHandler,
  unregisterRouteHandler,
} from '../oauthCallbackServer';

// Lazy reference to ContactWorkflowService — set after workflow init via setContactWorkflowService().
// LinkedIn plugin's onLoad captures a context with a getter that reads this variable.
let _lazyContactWorkflowService:
  | import('../../services/kg/workflows/ContactWorkflowService').ContactWorkflowService
  | null = null;

/**
 * Set the ContactWorkflowService reference for plugin contexts.
 * Called by ElectronAdapter after workflow initialization completes.
 */
export function setContactWorkflowService(
  svc: import('../../services/kg/workflows/ContactWorkflowService').ContactWorkflowService
): void {
  _lazyContactWorkflowService = svc;
}

/**
 * Initialize integration services
 */
export async function initializeIntegrationServices(
  db: IDatabaseAccess,
  dependencies: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgSettingsService: SettingsService;
    transactionManager: TransactionManager;
    suggestionRepository: AISuggestionRepository;
    activityRegistryService: ActivityRegistryService | null;
  }
): Promise<{
  opikService: OpikService;
  postHogService: PostHogService;
  appleSyncService: AppleContactsSyncService;
  macContactsChangeService: MacContactsChangeService;
  writeBackQueueService: WriteBackQueueService;
  conflictDetectionService: ConflictDetectionService;
  navigationTrackingService: NavigationTrackingService;
  networkStatusService: NetworkStatusService;
  offlineQueueService: OfflineQueueService;
  autoSyncScheduler: AppleContactsAutoSyncScheduler;
  pluginRegistry: PluginRegistry;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgSettingsService,
    transactionManager,
    suggestionRepository,
    activityRegistryService,
  } = dependencies;

  // --- Story 34.2/35.1: Gmail and LinkedIn migrated to PluginRegistry ---
  // Apple Contacts remains directly constructed here (Story 36.x).
  const opikService = new OpikService(kgEntityService, kgSettingsService);
  const postHogService = new PostHogService();
  const appleSyncService = new AppleContactsSyncService(
    db,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager,
    new PlatformChecker()
  );
  appleSyncService.setSettingsService(kgSettingsService);
  // Story 9-2: Change detection services
  const appleSyncStateRepo = new AppleSyncStateRepository(db);
  const changeQueueRepo = new ChangeQueueRepository(db);
  const changeDetector = new MacContactsChangeDetector(
    (appleSyncService as any).getMacContactsBridge?.() || {
      getChanges: async () => ({ contacts: [], deletes: [] }),
    },
    appleSyncStateRepo,
    changeQueueRepo
  );
  const macContactsChangeService = new MacContactsChangeService({
    changeDetector,
    changeQueueRepo,
    syncStateRepo: appleSyncStateRepo,
    entityService: kgEntityService as any,
    relationshipService: kgRelationshipService as any,
  });

  // Story 9-5: Auto-sync scheduler
  const autoSyncScheduler = new AppleContactsAutoSyncScheduler({
    changeService: macContactsChangeService,
    settingsService: kgSettingsService as any,
    syncService: appleSyncService as any,
  });

  // Story 9-3: Write-back and conflict services
  const writeBackQueueRepo = new WriteBackQueueRepository(db);
  const writeBackQueueService = new WriteBackQueueService(
    writeBackQueueRepo,
    appleSyncStateRepo
  );
  const conflictDetectionService = new ConflictDetectionService(
    kgEntityService as any,
    appleSyncStateRepo
  );

  const navigationTrackingService = new NavigationTrackingService(db);

  // --- Core services (NOT plugin candidates — stay here permanently) ---
  const networkStatusService = new NetworkStatusService();
  const offlineQueueService = new OfflineQueueService(networkStatusService);

  await Promise.all([
    opikService.initialize(),
    appleSyncService.initialize(),
    navigationTrackingService.initialize(),
  ]);

  // Story 6-8: Start network monitoring and queue processing
  networkStatusService.start();
  offlineQueueService.start();

  // Story 9-5: Start auto-sync scheduler (reads setting + permission internally)
  await autoSyncScheduler.start();

  // Story 34-2/35-1: Plugin registry — Gmail and LinkedIn are registered plugins.
  // plugin.{name}.enabled (defaults to true when no setting exists) controls loading.
  const pluginRegistry = new PluginRegistry();
  pluginRegistry.register(new GmailPlugin());
  pluginRegistry.register(new LinkedInPlugin());

  let auditLogService:
    | import('../../services/kg/privacy/AuditLogService').AuditLogService
    | null = null;
  try {
    const getAuditLog = getSharedAuditLogService();
    auditLogService = getAuditLog();
  } catch {
    // Privacy handlers not yet registered or AuditLogService not yet initialized —
    // plugins will receive null auditLogService. This is expected when
    // initializeIntegrationServices runs before registerHandlersWithFactory.
  }

  await pluginRegistry.loadAll((pluginName) =>
    buildElectronContext(pluginName, {
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      kgSettingsService,
      transactionManager,
      suggestionRepository,
      activityRegistryService,
      auditLogService,
      db,
      pluginRegistry,
    })
  );

  logger.info(
    'Integration services initialized: GmailPlugin, LinkedInPlugin, Opik, PostHog, AppleContacts, AutoSyncScheduler, NavigationTracking, NetworkStatus, OfflineQueue, PluginRegistry'
  );

  return {
    opikService,
    postHogService,
    appleSyncService,
    macContactsChangeService,
    writeBackQueueService,
    conflictDetectionService,
    navigationTrackingService,
    networkStatusService,
    offlineQueueService,
    autoSyncScheduler,
    pluginRegistry,
  };
}

/**
 * Build an ElectronConnectorContext for a plugin.
 * Extracted from initializeIntegrationServices for max-lines compliance.
 */
function buildElectronContext(
  pluginName: string,
  deps: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgSettingsService: SettingsService;
    transactionManager: TransactionManager;
    suggestionRepository: AISuggestionRepository;
    activityRegistryService: ActivityRegistryService | null;
    auditLogService:
      | import('../../services/kg/privacy/AuditLogService').AuditLogService
      | null;
    db: IDatabaseAccess;
    pluginRegistry: PluginRegistry;
  }
): ElectronConnectorContext {
  const baseContext = createPluginContext(
    pluginName,
    {
      entityService: deps.kgEntityService,
      relationshipService: deps.kgRelationshipService,
      searchService: deps.kgSearchService,
      settingsService: deps.kgSettingsService,
      transactionManager: deps.transactionManager,
    },
    deps.pluginRegistry
  );
  const oauthHandler = OAuthRedirectHandler.getInstance();
  const secureConfigService = new SecureConfigService(deps.db);
  return {
    ...baseContext,
    ipcFactory: ipcHandlerFactory,
    settingsService: deps.kgSettingsService,
    suggestionRepository: deps.suggestionRepository,
    auditLogService: deps.auditLogService,
    activityRegistryService: deps.activityRegistryService,
    db: deps.db as any,
    connectorRegistry,
    secureStorage: keychain,
    get contactWorkflowService() {
      if (!_lazyContactWorkflowService) {
        throw new Error(
          'ContactWorkflowService not yet initialized — plugins must not call this during onLoad. ' +
            'It is available only after ElectronAdapter completes workflow init.'
        );
      }
      return _lazyContactWorkflowService;
    },
    oauth: {
      startLoopbackServer: (config) =>
        oauthHandler.startLoopbackServer({
          ...config,
          host: config.host as '127.0.0.1' | '[::1]',
        }),
      registerCallback: (state, handler) =>
        oauthHandler.registerCallback(state, handler),
      unregisterCallback: (state) => oauthHandler.unregisterCallback(state),
      registerLinkedinImportHandler: (handler) =>
        oauthHandler.registerLinkedinImportHandler(handler),
      clearLinkedinImportHandler: () =>
        oauthHandler.clearLinkedinImportHandler(),
    },
    httpServer: {
      getPort: () => getOAuthCallbackPort(),
      registerRoutes: (prefix, handler) =>
        registerRouteHandler(prefix, handler),
      unregisterRoutes: (prefix) => unregisterRouteHandler(prefix),
    },
    electron: {
      openExternalUrl: async (url) => {
        const { shell } = await import('electron');
        await shell.openExternal(url);
      },
      openPath: async (path) => {
        const { shell } = await import('electron');
        return shell.openPath(path);
      },
      getResourcePath: async (...segments) => {
        const { app } = await import('electron');
        const pathMod = await import('path');
        const basePath = app.isPackaged
          ? process.resourcesPath
          : app.getAppPath();
        return pathMod.join(basePath, ...segments);
      },
      sendToRenderer: async (channel, data) => {
        const { BrowserWindow: BW } = await import('electron');
        const win = BW.getAllWindows()[0];
        if (win && !win.isDestroyed()) {
          win.webContents.send(channel, data);
        }
      },
    },
    secureConfig: {
      getOAuthCredential: async (provider, key) => {
        const result = await secureConfigService.getOAuthCredential(
          provider,
          key as 'client_id' | 'client_secret' | 'api_key' | 'endpoint' | 'host'
        );
        return result ?? undefined;
      },
    },
  };
}
