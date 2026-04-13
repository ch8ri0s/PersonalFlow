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

import { LinkedInService } from '../../services/kg/integrations/LinkedInService';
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
import { connectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import { ipcHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import { getSharedAuditLogService } from '../../electron/handlers/migrated/privacyHandlers';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { ElectronConnectorContext } from '../../plugins/core/ElectronConnectorContext';
import keychain from '../../utils/keychain';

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
  linkedinService: LinkedInService;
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

  // --- Story 34.2: Gmail migrated to PluginRegistry (plugin handles construction) ---
  // LinkedIn and Apple Contacts remain directly constructed here (Stories 35.1, 36.x).
  const linkedinService = new LinkedInService(
    kgEntityService,
    kgSettingsService
  );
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
    linkedinService.initialize(),
    opikService.initialize(),
    appleSyncService.initialize(),
    navigationTrackingService.initialize(),
  ]);

  // Story 6-8: Start network monitoring and queue processing
  networkStatusService.start();
  offlineQueueService.start();

  // Story 9-5: Start auto-sync scheduler (reads setting + permission internally)
  await autoSyncScheduler.start();

  // Story 34-2: Plugin registry — Gmail is the first registered plugin.
  // plugin.gmail.enabled (defaults to true when no setting exists) controls loading.
  const pluginRegistry = new PluginRegistry();
  pluginRegistry.register(new GmailPlugin());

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

  await pluginRegistry.loadAll((pluginName) => {
    const baseContext = createPluginContext(
      pluginName,
      {
        entityService: kgEntityService,
        relationshipService: kgRelationshipService,
        searchService: kgSearchService,
        settingsService: kgSettingsService,
        transactionManager,
      },
      pluginRegistry
    );
    // Extend with Electron-specific dependencies for connector plugins
    const electronContext: ElectronConnectorContext = {
      ...baseContext,
      ipcFactory: ipcHandlerFactory,
      settingsService: kgSettingsService,
      suggestionRepository,
      auditLogService,
      activityRegistryService,
      db: db as any,
      connectorRegistry,
      secureStorage: keychain,
    };
    return electronContext;
  });

  logger.info(
    'Integration services initialized: GmailPlugin, LinkedIn, Opik, PostHog, AppleContacts, AutoSyncScheduler, NavigationTracking, NetworkStatus, OfflineQueue, PluginRegistry'
  );

  return {
    linkedinService,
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
