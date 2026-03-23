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
import { Services } from '../types/serviceManager';
import { MainDatabaseService } from '../main/db/MainDatabaseService';

// Import type-only dependencies
import type { EntityService } from '../services/kg/EntityService.types';
import type { RelationshipService } from '../services/kg/RelationshipService.types';
import type { SearchService } from '../services/kg/SearchService.types';
import type { IntelligenceService } from '../services/kg/IntelligenceService.types';

// Import remaining services
import { SettingsService } from '../services/kg/SettingsService';
import { UserService } from '../services/kg/UserService';
import { WorkflowService } from '../services/kg/WorkflowService';
import { CSVParserService } from '../services/kg/workflows/CSVParserService';
import { ColumnMappingService } from '../services/kg/workflows/ColumnMappingService';
import { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import { BulkImportService } from '../services/kg/workflows/BulkImportService';
import { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../services/kg/workflows/ContactRelationService';
import { DuplicateReviewService } from '../services/kg/workflows/DuplicateReviewService';
import { ContactHydrationService } from '../services/kg/contacts/ContactHydrationService';
import { GmailService } from '../services/kg/integrations/GmailService';
import { GmailScanService } from '../services/kg/integrations/GmailScanService';
import { LinkedInService } from '../services/kg/integrations/LinkedInService';
import { AISuggestionRepository } from '../repositories/AISuggestionRepository';
import { OpikService } from '../services/kg/integrations/OpikService';
import { PostHogService } from '../services/kg/integrations/PostHogService';
import { AppleContactsSyncService } from '../services/kg/integrations/AppleContactsSyncService';
import type { MacContactsChangeService } from '../services/kg/integrations/MacContactsChangeService';
import type { WriteBackQueueService } from '../services/kg/integrations/WriteBackQueueService';
import type { ConflictDetectionService } from '../services/kg/integrations/ConflictDetectionService';
import { NavigationTrackingService } from '../services/kg/NavigationTrackingService';
import type { AIProcessManager } from '../services/ai/AIProcessManager';
import { NetworkStatusService } from '../services/NetworkStatusService';
import { OfflineQueueService } from '../services/OfflineQueueService';
import type { ActivityRegistryService } from '../services/kg/orchestration/ActivityRegistryService';
import type { NoteFileService } from '../services/kg/NoteFileService';

// Supporting services
import { TransactionManager } from '../services/kg/TransactionManager';
import { ValidationService } from '../services/kg/ValidationService';
import { HTMLParserService } from '../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../services/kg/StructuredOutputValidator';
import { RepositoryManager } from '../repositories/RepositoryManager';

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
    transactionManager,
  } = dependencies;

  // All 4 CSV import services are independent - initialize in parallel
  const csvParserService = new CSVParserService(db as any, repositoryManager);
  const columnMappingService = new ColumnMappingService(
    db as any,
    repositoryManager
  );
  const duplicateDetectionService = new DuplicateDetectionService(
    db as any,
    repositoryManager,
    kgSearchService
  );
  const bulkImportService = new BulkImportService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );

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

/**
 * Create the Services object with all initialized services
 */
export function createServicesObject(
  db: MainDatabaseService,
  services: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgIntelligenceService: IntelligenceService;
    kgWorkflowService: WorkflowService;
    kgEntityMergeService: EntityMergeService;
    kgContactWorkflowService: ContactWorkflowService;
    kgContactRelationService: ContactRelationService;
    kgDuplicateReviewService: DuplicateReviewService;
    contactHydrationService: ContactHydrationService;
    kgSettingsService: SettingsService;
    kgUserService: UserService;
    gmailService: GmailService;
    gmailScanService: GmailScanService;
    linkedinService: LinkedInService;
    opikService: OpikService;
    postHogService: PostHogService;
    appleSyncService: AppleContactsSyncService;
    macContactsChangeService: MacContactsChangeService;
    writeBackQueueService: WriteBackQueueService;
    conflictDetectionService: ConflictDetectionService;
    csvParserService: CSVParserService;
    columnMappingService: ColumnMappingService;
    duplicateDetectionService: DuplicateDetectionService;
    bulkImportService: BulkImportService;
    validationService: ValidationService;
    aiProcessManager: AIProcessManager;
    navigationTrackingService: NavigationTrackingService;
    networkStatusService: NetworkStatusService;
    offlineQueueService: OfflineQueueService;
    activityRegistryService: ActivityRegistryService;
    noteFileService: NoteFileService;
  }
): Services {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService,
    kgSettingsService,
    kgUserService,
    gmailService,
    gmailScanService,
    linkedinService,
    opikService,
    postHogService,
    appleSyncService,
    macContactsChangeService,
    writeBackQueueService,
    conflictDetectionService,
    csvParserService,
    columnMappingService,
    duplicateDetectionService,
    bulkImportService,
    validationService,
    aiProcessManager,
    navigationTrackingService,
    networkStatusService,
    offlineQueueService,
    activityRegistryService,
    noteFileService,
  } = services;
  return {
    // Core Infrastructure
    db: db as any,
    opikService: opikService as any,

    // AI PROCESS MANAGEMENT
    aiProcessManager: aiProcessManager as any,

    // THE 7 CORE KNOWLEDGE GRAPH SERVICES
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgDuplicateReviewService,
    contactHydrationService: contactHydrationService as any,
    kgSettingsService,
    kgUserService,

    // INTEGRATION SERVICES
    appleSyncService: appleSyncService as any,
    macContactsChangeService: macContactsChangeService as any,
    writeBackQueueService: writeBackQueueService as any,
    conflictDetectionService: conflictDetectionService as any,
    postHogAnalyticsService: postHogService as any,
    gmailService: gmailService as any,
    gmailScanService: gmailScanService as any,
    linkedInService: linkedinService as any,
    analyticsService: null, // TODO: Migrate to KG-based analytics
    connectorAnalytics: null, // TODO: Migrate connector analytics
    suggestionRepository: new AISuggestionRepository(db as any) as any,

    // VALIDATION SERVICE
    validationService: validationService as any,

    // CSV IMPORT SERVICES
    csvParserService: csvParserService as any,
    columnMappingService: columnMappingService as any,
    duplicateDetectionService: duplicateDetectionService as any,
    bulkImportService: bulkImportService as any,
    entityService: kgEntityService as any, // Alias for backward compatibility

    // NAVIGATION TRACKING SERVICE (Story 3.8)
    navigationTrackingService: navigationTrackingService as any,

    // NETWORK STATUS AND OFFLINE QUEUE SERVICES (Story 6-8)
    networkStatusService,
    offlineQueueService,

    // ACTIVITY REGISTRY SERVICE (Story 15.1)
    activityRegistryService,

    // NOTE FILE SERVICE (Story 17.1)
    noteFileService,
  } as Services;
}
