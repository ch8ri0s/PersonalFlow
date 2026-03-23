// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Services Initialization
 * Gmail, LinkedIn, Opik, PostHog, Apple Contacts
 */

import { logger } from '../../utils/logger';
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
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

/**
 * Initialize integration services
 */
export async function initializeIntegrationServices(
  db: MainDatabaseService,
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
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgSettingsService,
    transactionManager,
  } = dependencies;

  // All integration services are independent - initialize in parallel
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
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager,
    new PlatformChecker()
  );
  appleSyncService.setSettingsService(kgSettingsService);
  // Story 9-2: Change detection services
  const appleSyncStateRepo = new AppleSyncStateRepository(db as any);
  const changeQueueRepo = new ChangeQueueRepository(db as any);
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
  const writeBackQueueRepo = new WriteBackQueueRepository(db as any);
  const writeBackQueueService = new WriteBackQueueService(
    writeBackQueueRepo,
    appleSyncStateRepo
  );
  const conflictDetectionService = new ConflictDetectionService(
    kgEntityService as any,
    appleSyncStateRepo
  );

  const navigationTrackingService = new NavigationTrackingService(db as any);

  // Story 6-8: Network status and offline queue services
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

  logger.info(
    'Integration services initialized (parallel): Gmail, GmailScan, LinkedIn, Opik, PostHog, AppleContacts, AutoSyncScheduler, NavigationTracking, NetworkStatus, OfflineQueue'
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
  };
}
