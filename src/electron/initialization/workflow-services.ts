// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow Services Initialization
 * Contact workflows, merge, and deduplication services
 */

import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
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
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';
import { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';
import { StructuralRelationService } from '../../services/kg/relationship/StructuralRelationService';

/**
 * Initialize workflow services
 */
export async function initializeWorkflowServices(
  db: IDatabaseAccess,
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
  kgStructuralRelationService: StructuralRelationService;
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
    db,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService
  );
  await kgWorkflowService.initialize();
  logger.info('AIWorkflowService initialized');

  // Initialize repositories for merge operations
  const mergeHistoryRepo = new MergeHistoryRepository(db);
  const snapshotRepo = new ContactSnapshotRepository(db);
  const fieldProvenanceRepo = new FieldProvenanceRepository(db);

  // Initialize deduplication service early so EntityMergeService can use it
  const deduplicationService = new DeduplicationService(db);
  await deduplicationService.initialize();
  logger.info('DeduplicationService initialized');

  const kgEntityMergeService = new EntityMergeService(db, {
    entityService: kgEntityService,
    relationshipService: kgRelationshipService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
    fieldProvenanceRepo,
    deduplicationService,
  });
  await kgEntityMergeService.initialize();
  logger.info('EntityMergeService initialized');

  // Initialize ContactRelationService
  const kgContactRelationService = new ContactRelationService(
    db,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );
  await kgContactRelationService.initialize();
  logger.info('ContactRelationService initialized');

  const kgContactWorkflowService = new ContactWorkflowService({
    db,
    entityService: kgEntityService as unknown as EntityServiceFacade,
    relationshipService: kgRelationshipService,
    searchService: kgSearchService,
    validationService,
    transactionManager,
    contactRelationService: kgContactRelationService,
    opikService,
  });
  await kgContactWorkflowService.initialize();
  logger.info('ContactWorkflowService initialized');

  // Initialize duplicate management
  const duplicateGroupRepo = new DuplicateGroupRepository(db);

  // Initialize ContactHydrationService for batch hydration of contacts with emails/phones
  const contactHydrationService = new ContactHydrationService(db);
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

  // Story 48.1/48.2: StructuralRelationService wires tier:'structural' relations
  // in all import pipelines. Instantiated here (after core KG services are ready)
  // so it can be injected into BulkImportService and plugin contexts.
  const kgStructuralRelationService = new StructuralRelationService(
    kgRelationshipService as any,
    kgEntityService as any,
    kgSearchService as any
  );
  logger.info('StructuralRelationService initialized');

  return {
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    deduplicationService,
    kgStructuralRelationService,
  };
}
