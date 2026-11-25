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
import type { GraphChangePort } from '../../services/kg/graphChange/GraphChangePort';
import { ValidationService } from '../../services/kg/ValidationService';
import { DuplicateGroupRepository } from '../../repositories/DuplicateGroupRepository';
import { AggregationRuleRepository } from '../../repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../repositories/ContactSourceRecordRepository';
import { MergeHistoryRepository } from '../../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../../repositories/ContactSnapshotRepository';
import { FieldProvenanceRepository } from '../../repositories/FieldProvenanceRepository';
import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';
import { ContactHydrationService } from '../../services/kg/contacts/ContactHydrationService';
import { UnifiedDedupMatcher } from '../../services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../../services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../../services/kg/workflows/deduplication/AggregateRecomputeService';
import { createStoredStateBlockingKeyService } from '../../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { HistoricalDedupSweep } from '../../services/kg/workflows/deduplication/HistoricalDedupSweep';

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
    graphChangePort?: GraphChangePort;
  }
): Promise<{
  kgWorkflowService: AIWorkflowService;
  kgEntityMergeService: EntityMergeService;
  kgContactWorkflowService: ContactWorkflowService;
  kgContactRelationService: ContactRelationService;
  kgDuplicateReviewService: DuplicateReviewService;
  contactHydrationService: ContactHydrationService;
  deduplicationService: DeduplicationService;
  historicalDedupSweep: HistoricalDedupSweep;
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

  // Story 52.4 Phase 2: build the UnifiedDedupMatcher (Fellegi-Sunter) with
  // its same-source (ContactSourceRecordRepository) and keep-separate
  // (AggregationRuleService) inputs, then route the live pipeline's Contact
  // comparisons through it. Company comparisons stay on their strategy.
  const aggregationRuleRepo = new AggregationRuleRepository(db);
  const contactSourceRecordRepo = new ContactSourceRecordRepository(db);
  const aggregateRecomputeService = new AggregateRecomputeService({
    ruleRepo: aggregationRuleRepo,
    sourceRecordRepo: contactSourceRecordRepo,
  });
  const aggregationRuleService = new AggregationRuleService({
    ruleRepo: aggregationRuleRepo,
    recomputeService: aggregateRecomputeService,
  });
  const unifiedDedupMatcher = new UnifiedDedupMatcher({
    sourceRecordRepo: contactSourceRecordRepo,
    aggregationRuleService,
  });

  // Initialize deduplication service early so EntityMergeService can use it
  const deduplicationService = new DeduplicationService(
    db,
    {},
    unifiedDedupMatcher
  );
  await deduplicationService.initialize();
  logger.info('DeduplicationService initialized');

  // DW-282: the stored-state blocking-key service (properties, then
  // Email/Phone relations and source records). One instance is shared by
  // the merge service (DW-301: re-key after merge/undo) and the sweep below.
  const blockingKeyService = createStoredStateBlockingKeyService(
    db,
    contactSourceRecordRepo
  );

  const kgEntityMergeService = new EntityMergeService(db, {
    entityService: kgEntityService,
    relationshipService: kgRelationshipService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
    fieldProvenanceRepo,
    deduplicationService,
    graphChangePort: dependencies.graphChangePort,
    blockingKeyService,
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
    // Story 52.4 Phase 3: route creation-time auto-merge decisions through
    // the same UnifiedDedupMatcher instance built above.
    unifiedMatcher: unifiedDedupMatcher,
    // DW-303: announce review groups the background check queues.
    graphChangePort: dependencies.graphChangePort,
  });
  await kgContactWorkflowService.initialize();
  logger.info('ContactWorkflowService initialized');

  // Initialize duplicate management (aggregationRuleRepo built above for the
  // UnifiedDedupMatcher; reused here for the review service).
  const duplicateGroupRepo = new DuplicateGroupRepository(db);

  // Initialize ContactHydrationService for batch hydration of contacts with emails/phones
  const contactHydrationService = new ContactHydrationService(db);
  await contactHydrationService.initialize();
  logger.info('ContactHydrationService initialized');

  const kgDuplicateReviewService = new DuplicateReviewService(
    duplicateGroupRepo,
    deduplicationService,
    kgEntityService as any as EntityServiceFacade,
    contactHydrationService,
    aggregationRuleRepo
  );
  await kgDuplicateReviewService.initialize();
  logger.info('DuplicateReviewService initialized');

  // Story 52.7 Phase B: the batched, resumable corpus sweep. Reuses the
  // same `unifiedDedupMatcher`/`contactSourceRecordRepo` instances built
  // above (so same-source/keep-separate resolution is identical to the
  // live pipeline) plus a fresh `BlockingKeyService` for candidate lookup.
  // Not invoked here — the composition root wires it into
  // `DuplicateDetectionService.setHistoricalDedupSweep()` (a later init
  // phase) so it's reachable via `runHistoricalSweep()`.
  // DW-282: the targeted per-contact check recomputes keys and scores pairs
  // from stored state — it reuses the stored-state `blockingKeyService`
  // built above for the merge service.
  const historicalDedupSweep = new HistoricalDedupSweep({
    db,
    matcher: unifiedDedupMatcher,
    blockingKeyService,
    duplicateGroupRepo,
    entityMergeService: kgEntityMergeService,
    sourceRecordRepo: contactSourceRecordRepo,
  });

  return {
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    deduplicationService,
    historicalDedupSweep,
  };
}
