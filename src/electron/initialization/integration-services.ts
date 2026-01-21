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
import { LinkedInService } from '../../services/kg/integrations/LinkedInService';
import { OpikService } from '../../services/kg/integrations/OpikService';
import { PostHogService } from '../../services/kg/integrations/PostHogService';
import { AppleContactsSyncService } from '../../services/kg/integrations/AppleContactsSyncService';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { PlatformChecker } from '../../utils/PlatformChecker';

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
  linkedinService: LinkedInService;
  opikService: OpikService;
  postHogService: PostHogService;
  appleSyncService: AppleContactsSyncService;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgSettingsService,
    transactionManager,
  } = dependencies;

  // All 5 integration services are independent - initialize in parallel
  const gmailService = new GmailService(kgEntityService, kgSettingsService);
  const linkedinService = new LinkedInService(
    kgEntityService,
    kgSettingsService
  );
  const opikService = new OpikService(kgEntityService, kgSettingsService);
  const postHogService = new PostHogService(kgEntityService, kgSettingsService);
  const appleSyncService = new AppleContactsSyncService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager,
    new PlatformChecker()
  );

  await Promise.all([
    gmailService.initialize(),
    linkedinService.initialize(),
    opikService.initialize(),
    postHogService.initialize(),
    appleSyncService.initialize(),
  ]);
  logger.info(
    'Integration services initialized (parallel): Gmail, LinkedIn, Opik, PostHog, AppleContacts'
  );

  return {
    gmailService,
    linkedinService,
    opikService,
    postHogService,
    appleSyncService,
  };
}
