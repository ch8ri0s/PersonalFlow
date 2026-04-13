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

import { GmailService } from '../../services/kg/integrations/GmailService';
import { GmailScanService } from '../../services/kg/integrations/GmailScanService';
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
  }
): Promise<{
  gmailService: GmailService;
  gmailScanService: GmailScanService;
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
  } = dependencies;

  // --- Future plugin candidates (Stories 34.2, 35.1) ---
  // Gmail, LinkedIn, Apple Contacts will migrate to PluginRegistry plugins.
  // For now they remain directly constructed here.
  const gmailService = new GmailService(kgEntityService, kgSettingsService);
  const gmailScanService = new GmailScanService(
    gmailService as any,
    kgEntityService
  );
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
    gmailService.initialize(),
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

  // Story 34-1: Plugin registry — plugins register here, loadAll() reads
  // plugin.{name}.enabled to decide which to activate.
  // No plugins are registered yet — Gmail/LinkedIn migration is Stories 34.2/35.1.
  const pluginRegistry = new PluginRegistry();
  await pluginRegistry.loadAll((pluginName) =>
    createPluginContext(
      pluginName,
      {
        entityService: kgEntityService,
        relationshipService: kgRelationshipService,
        searchService: kgSearchService,
        settingsService: kgSettingsService,
        transactionManager,
      },
      pluginRegistry
    )
  );

  logger.info(
    'Integration services initialized (parallel): Gmail, GmailScan, LinkedIn, Opik, PostHog, AppleContacts, AutoSyncScheduler, NavigationTracking, NetworkStatus, OfflineQueue, PluginRegistry'
  );

  return {
    gmailService,
    gmailScanService,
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
