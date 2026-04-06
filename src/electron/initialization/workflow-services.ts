// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow Services Initialization
 * Contact workflows, merge, and deduplication services
 */

import { logger } from '../../utils/logger';
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { IntelligenceService } from '../../services/kg/IntelligenceService.types';
import type { OpikService } from '../../services/kg/integrations/OpikService';

import { AIWorkflowService } from '../../services/kg/AIWorkflowService';
import { EntityMergeService } from '../../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../services/kg/workflows/ContactRelationService';
import { DuplicateReviewService } from '../../services/kg/workflows/DuplicateReviewService';
import { DeduplicationService } from '../../services/kg/workflows/deduplication/DeduplicationService';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { ValidationService } from '../../services/kg/ValidationService';
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
import { MergeHistoryRepository } from '../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../repositories/ContactSnapshotRepository';
import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';
import { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';

/**
 * Initialize workflow services
 */
export async function initializeWorkflowServices(
  db: MainDatabaseService,
  dependencies: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgIntelligenceService: IntelligenceService;
    transactionManager: TransactionManager;
    validationService: ValidationService;
    opikService: OpikService;
  }
): Promise<{
  kgWorkflowService: AIWorkflowService;
  kgEntityMergeService: EntityMergeService;
  kgContactWorkflowService: ContactWorkflowService;
  kgContactRelationService: ContactRelationService;
  kgDuplicateReviewService: DuplicateReviewService;
  contactHydrationService: ContactHydrationService;
  deduplicationService: DeduplicationService;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    transactionManager,
    validationService,
    opikService,
  } = dependencies;

  const kgWorkflowService = new AIWorkflowService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService
  );
  await kgWorkflowService.initialize();
  logger.info('AIWorkflowService initialized');

  // Initialize repositories for merge operations
  const mergeHistoryRepo = new MergeHistoryRepository(db as any);
  const snapshotRepo = new ContactSnapshotRepository(db as any);

  // Initialize deduplication service early so EntityMergeService can use it
  const deduplicationService = new DeduplicationService(db as any);
  await deduplicationService.initialize();
  logger.info('DeduplicationService initialized');

  const kgEntityMergeService = new EntityMergeService(db as any, {
    entityService: kgEntityService,
    relationshipService: kgRelationshipService,
    searchService: kgSearchService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
    deduplicationService,
  });
  await kgEntityMergeService.initialize();
  logger.info('EntityMergeService initialized');

  // Initialize ContactRelationService
  const kgContactRelationService = new ContactRelationService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );
  await kgContactRelationService.initialize();
  logger.info('ContactRelationService initialized');

  const kgContactWorkflowService = new ContactWorkflowService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    validationService,
    transactionManager,
    kgContactRelationService,
    opikService
  );
  await kgContactWorkflowService.initialize();
  logger.info('ContactWorkflowService initialized');

  // Initialize duplicate management
  const duplicateGroupRepo = new DuplicateGroupRepository(db as any);

  // Initialize ContactHydrationService for batch hydration of contacts with emails/phones
  const contactHydrationService = new ContactHydrationService(db as any);
  await contactHydrationService.initialize();
  logger.info('ContactHydrationService initialized');

  const kgDuplicateReviewService = new DuplicateReviewService(
    duplicateGroupRepo,
    deduplicationService,
    kgEntityService as any as EntityServiceFacade,
    contactHydrationService
  );
  await kgDuplicateReviewService.initialize();
  logger.info('DuplicateReviewService initialized');

  return {
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    deduplicationService,
  };
}
