// SPDX-License-Identifier: EUPL-1.2
/**
 * Service Initialization Module
 *
 * Contains all phase initialization functions for PersonalFlow services.
 * Extracted from serviceManager.ts to comply with max-lines ESLint rule.
 *
 * This module handles the 8-phase initialization process:
 * 1. Database and supporting services
 * 2. Core KG services (Entity, Relationship, Search)
 * 3. Intelligence services (AI, embeddings)
 * 4. Workflow services
 * 5. CSV import services
 * 6. User and settings services
 * 7. Integration services (Gmail, LinkedIn, etc.)
 * 8. Services object construction
 */

import { logger } from '../utils/logger';
import { MainDatabaseService } from '../main/db/MainDatabaseService';

// Import type-only dependencies
import type { EntityService } from '../services/kg/EntityService.types';
import type { RelationshipService } from '../services/kg/RelationshipService.types';
import type { SearchService } from '../services/kg/SearchService.types';

// Import remaining services
import { SettingsService } from '../services/kg/SettingsService';
import { UserService } from '../services/kg/UserService';
import { CSVParserService } from '../services/kg/workflows/CSVParserService';
import { ColumnMappingService } from '../services/kg/workflows/ColumnMappingService';
import { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import { BulkImportService } from '../services/kg/workflows/BulkImportService';

// Supporting services
import { TransactionManager } from '../services/kg/TransactionManager';
import { ValidationService } from '../services/kg/ValidationService';
import { HTMLParserService } from '../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../services/kg/StructuredOutputValidator';
import { RepositoryManager } from '../repositories/RepositoryManager';
import { AggregationRuleRepository } from '../repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../repositories/ContactSourceRecordRepository';
import { UnifiedDedupMatcher } from '../services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { AggregationRuleService } from '../services/kg/workflows/deduplication/AggregationRuleService';
import { AggregateRecomputeService } from '../services/kg/workflows/deduplication/AggregateRecomputeService';
import type { HistoricalDedupSweep } from '../services/kg/workflows/deduplication/HistoricalDedupSweep';
import { createStoredStateBlockingKeyService } from '../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

// Re-export initialization modules
export { initializeCoreKgServices } from './initialization/core-services';
export { initializeIntelligenceServices } from './initialization/intelligence-services';
export { initializeWorkflowServices } from './initialization/workflow-services';
export { initializeIntegrationServices } from './initialization/integration-services';

/**
 * Initialize database and supporting services
 */
export async function initializeDatabaseAndSupport(
  db: MainDatabaseService
): Promise<{
  transactionManager: TransactionManager;
  validationService: ValidationService;
  htmlParserService: HTMLParserService;
  structuredOutputValidator: StructuredOutputValidator;
}> {
  const transactionManager = new TransactionManager(db as any);
  const validationService = new ValidationService();

  // Initialize HTML parser and structured output validator in parallel (no dependencies)
  const htmlParserService = new HTMLParserService();
  const structuredOutputValidator = new StructuredOutputValidator();

  await Promise.all([
    htmlParserService.initialize(),
    structuredOutputValidator.initialize(),
  ]);
  logger.info(
    'HTMLParserService and StructuredOutputValidator initialized (parallel)'
  );

  return {
    transactionManager,
    validationService,
    htmlParserService,
    structuredOutputValidator,
  };
}

/**
 * Initialize CSV import services
 */
export async function initializeCSVImportServices(
  db: MainDatabaseService,
  dependencies: {
    repositoryManager: RepositoryManager;
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    validationService: ValidationService;
    transactionManager: TransactionManager;
    /**
     * Optional — when provided, BulkImportService delegates relation
     * creation for imported Contact entities to the existing
     * ContactRelationService (same path ContactWorkflowService uses).
     * Without this, bulk-imported contacts are created with no graph
     * relations. See Story 10.1 post-review C2 fix.
     */
    kgContactRelationService?: import('../services/kg/workflows/ContactRelationService').ContactRelationService;
    /**
     * Story 5.14: optional deep-scan deps wired into DuplicateDetectionService
     * so the first dedup run after Gmail onboarding refreshes the full
     * mailbox before scanning. Settings + EntityService are already
     * available at CSV-init time; the Gmail scan service is supplied via a
     * getter because the GmailPlugin loads on a separate phase and may
     * resolve null when the plugin is disabled.
     */
    kgSettingsService?: SettingsService;
    /**
     * Story 5.14: getter that resolves the GmailScanService at run time —
     * deferred so we capture the instance owned by the GmailPlugin even
     * though the plugin loads after CSV import services. Returns null when
     * the plugin is unloaded; the dedup pipeline treats that as "skip the
     * deep-scan prelude" and proceeds normally.
     */
    getGmailScanService?: () => unknown | null;
    /**
     * Story 52.7 Phase B: the corpus-migration sweep, built in the workflow
     * init phase (it needs `EntityMergeService`, which lives there — this
     * phase only builds a second, `DuplicateScanService`-scoped
     * `UnifiedDedupMatcher`). Wired onto `DuplicateDetectionService` via
     * `setHistoricalDedupSweep` so `runHistoricalSweep()` is reachable.
     */
    historicalDedupSweep?: HistoricalDedupSweep;
  }
): Promise<{
  csvParserService: CSVParserService;
  columnMappingService: ColumnMappingService;
  duplicateDetectionService: DuplicateDetectionService;
  bulkImportService: BulkImportService;
}> {
  const {
    repositoryManager,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    validationService,
    transactionManager,
    kgContactRelationService,
    kgSettingsService,
    getGmailScanService,
    historicalDedupSweep,
  } = dependencies;

  // All 4 CSV import services are independent - initialize in parallel
  const csvParserService = new CSVParserService(db as any, repositoryManager);
  const columnMappingService = new ColumnMappingService(
    db as any,
    repositoryManager
  );

  // Story 52.4 Phase 3: build the same UnifiedDedupMatcher wiring Phase 2
  // added for the live pipeline/deduplication service, so the on-demand
  // scan path (DuplicateDetectionService -> DuplicateScanService) also
  // routes through the one-engine Fellegi-Sunter matcher with real
  // same-source/keep-separate resolution.
  const aggregationRuleRepo = new AggregationRuleRepository(db as any);
  const contactSourceRecordRepo = new ContactSourceRecordRepository(db as any);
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

  const duplicateDetectionService = new DuplicateDetectionService(
    db as any,
    repositoryManager,
    kgSearchService,
    unifiedDedupMatcher
  );
  const bulkImportService = new BulkImportService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );
  bulkImportService.setValidationService(validationService);
  // DW-1294: CSV preview, CSV commit and vCard import decide duplicates
  // with the app's matcher (UnifiedDedupMatcher band), not the legacy
  // SearchService search at 0.7.
  bulkImportService.setContactDuplicateMatching({
    unifiedMatcher: unifiedDedupMatcher,
    // Only the pure `computeKeys` is used, on each contact's PROPERTIES:
    // the stored-state readers (Email/Phone entities, source records) are
    // not consulted, so a contact whose email lives only there is not
    // found by it (DW-1299).
    blockingKeys: createStoredStateBlockingKeyService(
      db as unknown as IDatabaseAccess,
      contactSourceRecordRepo
    ),
    loadContacts: async () => {
      const result = await kgEntityService.searchEntities({ type: 'Contact' });
      if (!result.success || !result.data) {
        throw new Error(result.error || 'Could not read contacts');
      }
      return result.data;
    },
  });
  if (kgContactRelationService) {
    bulkImportService.setContactRelationService(kgContactRelationService);
  }

  // Story 5.14: wire deep-scan dependencies. We require all three so partial
  // wiring (e.g. settings without entity service) doesn't silently misbehave.
  if (kgSettingsService && kgEntityService && getGmailScanService) {
    duplicateDetectionService.setDeepScanDeps({
      settingsService: kgSettingsService as any,
      entityService: kgEntityService as any,
      getGmailScanService: getGmailScanService as any,
    });
  }

  // Story 52.7 Phase B: wire the corpus-migration sweep, if the caller
  // built one (see `initializeWorkflowServices`).
  if (historicalDedupSweep) {
    duplicateDetectionService.setHistoricalDedupSweep(historicalDedupSweep);
  }

  await Promise.all([
    csvParserService.initialize(),
    columnMappingService.initialize(),
    duplicateDetectionService.initialize(),
    bulkImportService.initialize(),
  ]);
  logger.info(
    'CSV import services initialized (parallel): Parser, ColumnMapping, DuplicateDetection, BulkImport'
  );

  return {
    csvParserService,
    columnMappingService,
    duplicateDetectionService,
    bulkImportService,
  };
}

/**
 * Initialize user and settings services
 */
export async function initializeUserServices(
  db: MainDatabaseService,
  kgEntityService: EntityService,
  transactionManager: TransactionManager
): Promise<{
  kgSettingsService: SettingsService;
  kgUserService: UserService;
}> {
  const kgSettingsService = new SettingsService(
    db as any,
    kgEntityService,
    transactionManager
  );
  await kgSettingsService.initialize();
  logger.info('SettingsService initialized');

  const kgUserService = new UserService(
    db as any,
    kgEntityService,
    kgSettingsService
  );
  await kgUserService.initialize();
  logger.info('UserService initialized');

  return { kgSettingsService, kgUserService };
}
