/**
 * Knowledge Graph Service Manager - TRUE KG-first Architecture
 *
 * Initializes ONLY the 7 core Knowledge Graph services.
 * No more legacy relational services.
 */

import { app } from 'electron';
import { logger, logError } from '../utils/logger';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/serviceManager';
import { MainDatabaseService } from '../main/db/MainDatabaseService';
import { paths } from './appSetup';

// Import ONLY the 7 core KG services
import type { EntityService } from '../services/kg/EntityService.types';
import { EntityServiceFacade } from '../services/kg/EntityServiceFacade';
import { EntityQueryBuilder } from '../services/kg/query/EntityQueryBuilder';
import { EntityValidationService } from '../services/kg/validation/EntityValidationService';
import { EntityCacheService } from '../services/kg/cache/EntityCacheService';
import { EntityCRUDService } from '../services/kg/crud/EntityCRUDService';
import { EntityBatchService } from '../services/kg/batch/EntityBatchService';
import { ContactListService } from '../services/kg/contacts/ContactListService';
import { RelationshipServiceFacade } from '../services/kg/RelationshipServiceFacade';
import type { RelationshipService } from '../services/kg/RelationshipService.types';
import { SearchServiceFacade } from '../services/kg/SearchServiceFacade';
import type { SearchService } from '../services/kg/SearchService.types';
import { IntelligenceServiceFacade } from '../services/kg/IntelligenceServiceFacade';
import type { IntelligenceService } from '../services/kg/IntelligenceService.types';
import { WorkflowService } from '../services/kg/WorkflowService';
import { SettingsService } from '../services/kg/SettingsService';
import { UserService } from '../services/kg/UserService';

// Workflow-specific services (SOLID principle)
import { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../services/kg/workflows/ContactRelationService';
import { CSVParserService } from '../services/kg/workflows/CSVParserService';
import { ColumnMappingService } from '../services/kg/workflows/ColumnMappingService';
import { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import { BulkImportService } from '../services/kg/workflows/BulkImportService';
import { DeduplicationService } from '../services/kg/workflows/deduplication/DeduplicationService';

// Integration services (KG-compatible)
import { GmailService } from '../services/kg/integrations/GmailService';
import { LinkedInService } from '../services/kg/integrations/LinkedInService';
import { OpikService } from '../services/kg/integrations/OpikService';
import { PostHogService } from '../services/kg/integrations/PostHogService';
import { AppleContactsSyncService } from '../services/kg/integrations/AppleContactsSyncService';

// Supporting services
import { TransactionManager } from '../services/kg/TransactionManager';
import { ValidationService } from '../services/kg/ValidationService';
import { TransformersService } from '../services/kg/TransformersService';
import { HTMLParserService } from '../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../services/kg/StructuredOutputValidator';
import { EntityEmbeddingService } from '../services/kg/EntityEmbeddingService';
import { RepositoryManager } from '../repositories/RepositoryManager';
import { PlatformChecker } from '../utils/PlatformChecker';

// AI Provider Abstraction Layer
import { AIProviderManager } from '../services/ai/AIProviderManager';

import path from 'path';
import { initializeAIConfig } from '../config/ai.config';

// Service instances
let services: Services | null = null;
let isInitializing = false;
let initializationComplete = false;

/**
 * Initialize database and supporting services
 */
async function initializeDatabaseAndSupport(db: MainDatabaseService): Promise<{
  transactionManager: TransactionManager;
  validationService: ValidationService;
  htmlParserService: HTMLParserService;
  structuredOutputValidator: StructuredOutputValidator;
}> {
  const transactionManager = new TransactionManager(db as any);
  const validationService = new ValidationService();

  const htmlParserService = new HTMLParserService();
  await htmlParserService.initialize();
  logger.info('HTMLParserService initialized');

  const structuredOutputValidator = new StructuredOutputValidator();
  await structuredOutputValidator.initialize();
  logger.info('StructuredOutputValidator initialized');

  return { transactionManager, validationService, htmlParserService, structuredOutputValidator };
}

/**
 * Initialize core KG services (Entity, Relationship, Search)
 *
 * EntityService is now refactored into specialized services following SOLID principles:
 * - EntityQueryBuilder: Complex SQL query construction
 * - EntityValidationService: Type-specific validation and sanitization
 * - EntityCacheService: LRU caching with hit/miss tracking
 * - EntityCRUDService: Basic CRUD operations
 * - EntityBatchService: Batch operations with chunking
 * - ContactListService: Materialized view for contact lists
 * - EntityServiceFacade: Backward compatibility facade
 */
async function initializeCoreKgServices(db: MainDatabaseService): Promise<{
  kgEntityService: EntityService;
  kgRelationshipService: RelationshipService;
  kgSearchService: SearchService;
}> {
  // Phase 1: Initialize specialized EntityService components
  logger.info('Initializing refactored EntityService components...');

  const entityQueryBuilder = new EntityQueryBuilder(db as any);
  await entityQueryBuilder.initialize();
  logger.info('✓ EntityQueryBuilder initialized');

  const entityValidationService = new EntityValidationService(db as any);
  await entityValidationService.initialize();
  logger.info('✓ EntityValidationService initialized');

  const entityCacheService = new EntityCacheService(db as any);
  await entityCacheService.initialize();
  logger.info('✓ EntityCacheService initialized (LRU cache with 1000 max size)');

  // Phase 2: Initialize CRUD service
  const entityCRUDService = new EntityCRUDService(
    db as any,
    entityValidationService,
    entityCacheService
  );
  await entityCRUDService.initialize();
  logger.info('✓ EntityCRUDService initialized');

  // Phase 3: Initialize batch service
  const entityBatchService = new EntityBatchService(db as any);
  await entityBatchService.initialize();
  logger.info('✓ EntityBatchService initialized (batch operations with chunking)');

  // Phase 4: Initialize contact list service
  const contactListService = new ContactListService(db as any);
  await contactListService.initialize();
  logger.info('✓ ContactListService initialized (materialized view pattern)');

  // Phase 5: Initialize EntityServiceFacade with all dependencies
  const kgEntityService = new EntityServiceFacade(
    db as any,
    entityCRUDService,
    entityBatchService,
    entityQueryBuilder,
    entityCacheService,
    contactListService,
    entityValidationService
  ) as unknown as EntityService;
  await kgEntityService.initialize();
  logger.info('✓ EntityServiceFacade initialized (backward compatible with EntityService)');
  logger.info('✓ EntityService refactoring complete: 1 monolithic → 6 specialized services');

  // Phase 6: Initialize RelationshipServiceFacade with all dependencies
  const kgRelationshipService = new RelationshipServiceFacade(db as any) as unknown as RelationshipService;
  await kgRelationshipService.initialize();
  logger.info('✓ RelationshipServiceFacade initialized (backward compatible with RelationshipService)');
  logger.info('✓ RelationshipService refactoring complete: 1 monolithic → 4 specialized services');

  // Phase 7: Initialize SearchServiceFacade with all dependencies
  const kgSearchService = new SearchServiceFacade(db as any) as unknown as SearchService;
  await kgSearchService.initialize();
  logger.info('✓ SearchServiceFacade initialized (backward compatible with SearchService)');
  logger.info('✓ SearchService refactoring complete: 1 monolithic → 5 specialized services');

  return { kgEntityService, kgRelationshipService, kgSearchService };
}

/**
 * Initialize AI and intelligence services
 */
async function initializeIntelligenceServices(
  db: MainDatabaseService,
  kgEntityService: EntityService,
  kgRelationshipService: RelationshipService,
  kgSearchService: SearchService,
  htmlParserService: HTMLParserService,
  structuredOutputValidator: StructuredOutputValidator
): Promise<{
  transformersService: TransformersService;
  aiProviderManager: AIProviderManager;
  entityEmbeddingService: EntityEmbeddingService;
  kgIntelligenceService: IntelligenceService;
  repositoryManager: RepositoryManager;
}> {
  const transformersService = new TransformersService(db as any, {
    useLocalModels: true,
    embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    textModel: 'Xenova/flan-t5-base',
    cacheModels: true,
    modelsPath: path.join(app.getPath('userData'), 'models'),
  });
  await transformersService.initialize();
  logger.info('TransformersService initialized with upgraded Flan-T5-base model');

  // Phase 7.5: Initialize AIProviderManager for provider abstraction
  const aiProviderManager = new AIProviderManager(db as any, {
    preferredProvider: 'auto', // Auto-detect Ollama, fallback to Transformers
    enableFallback: true,
  });
  await aiProviderManager.initialize();
  logger.info('✓ AIProviderManager initialized (auto: Ollama → Transformers fallback)');
  logger.info(`✓ Active AI provider: ${aiProviderManager.getActiveProvider()}`);

  // Initialize RepositoryManager to access VectorRepository and EntityRepository
  const repositoryManager = new RepositoryManager(db as any);
  await repositoryManager.initialize();
  logger.info('RepositoryManager initialized');

  const vectorRepository = repositoryManager.getVectorRepository();
  const entityRepository = repositoryManager.getEntityRepository();

  // Initialize EntityEmbeddingService for orchestrating embedding generation
  const entityEmbeddingService = new EntityEmbeddingService(
    db as any,
    transformersService,
    vectorRepository || undefined,
    entityRepository
  );
  await entityEmbeddingService.initialize();
  logger.info('EntityEmbeddingService initialized' + (vectorRepository ? ' with vector search support' : ''));

  // Phase 8: Initialize IntelligenceServiceFacade with AIProviderManager
  const kgIntelligenceService = new IntelligenceServiceFacade(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    aiProviderManager,        // Use AIProviderManager instead of TransformersService
    htmlParserService,
    structuredOutputValidator
  ) as unknown as IntelligenceService;
  await kgIntelligenceService.initialize();
  logger.info('✓ IntelligenceServiceFacade initialized with AIProviderManager');
  logger.info('✓ IntelligenceService refactoring complete: 1 monolithic → 5 specialized services');
  logger.info('✓ AI provider abstraction active: supports Ollama + Transformers.js with fallback');

  return { transformersService, aiProviderManager, entityEmbeddingService, kgIntelligenceService, repositoryManager };
}

/**
 * Initialize workflow services
 */
async function initializeWorkflowServices(
  db: MainDatabaseService,
  kgEntityService: EntityService,
  kgRelationshipService: RelationshipService,
  kgSearchService: SearchService,
  kgIntelligenceService: IntelligenceService,
  transactionManager: TransactionManager,
  validationService: ValidationService,
  opikService: OpikService
): Promise<{
  kgWorkflowService: WorkflowService;
  kgEntityMergeService: EntityMergeService;
  kgContactWorkflowService: ContactWorkflowService;
  kgContactRelationService: ContactRelationService;
}> {
  const kgWorkflowService = new WorkflowService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService
  );
  await kgWorkflowService.initialize();
  logger.info('WorkflowService initialized');

  const kgEntityMergeService = new EntityMergeService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );
  await kgEntityMergeService.initialize();
  logger.info('EntityMergeService initialized');

  // Initialize ContactRelationService for relationship management
  const kgContactRelationService = new ContactRelationService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService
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

  return { kgWorkflowService, kgEntityMergeService, kgContactWorkflowService, kgContactRelationService };
}

/**
 * Initialize CSV import services
 */
async function initializeCSVImportServices(
  db: MainDatabaseService,
  repositoryManager: RepositoryManager,
  kgEntityService: EntityService,
  kgRelationshipService: RelationshipService,
  kgSearchService: SearchService,
  validationService: ValidationService,
  transactionManager: TransactionManager
): Promise<{
  csvParserService: CSVParserService;
  columnMappingService: ColumnMappingService;
  duplicateDetectionService: DuplicateDetectionService;
  bulkImportService: BulkImportService;
}> {
  const csvParserService = new CSVParserService(db as any, repositoryManager);
  await csvParserService.initialize();
  logger.info('CSVParserService initialized');

  const columnMappingService = new ColumnMappingService(db as any, repositoryManager);
  await columnMappingService.initialize();
  logger.info('ColumnMappingService initialized');

  const duplicateDetectionService = new DuplicateDetectionService(
    db as any,
    repositoryManager,
    kgSearchService
  );
  await duplicateDetectionService.initialize();
  logger.info('DuplicateDetectionService initialized');

  const bulkImportService = new BulkImportService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager
  );
  await bulkImportService.initialize();
  logger.info('BulkImportService initialized');

  return { csvParserService, columnMappingService, duplicateDetectionService, bulkImportService };
}

/**
 * Initialize user and settings services
 */
async function initializeUserServices(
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
 * Initialize integration services
 */
async function initializeIntegrationServices(
  kgEntityService: EntityService,
  kgRelationshipService: RelationshipService,
  kgSearchService: SearchService,
  kgSettingsService: SettingsService,
  transactionManager: TransactionManager,
  db: MainDatabaseService
): Promise<{
  gmailService: GmailService;
  linkedinService: LinkedInService;
  opikService: OpikService;
  postHogService: PostHogService;
  appleSyncService: AppleContactsSyncService;
  deduplicationService: DeduplicationService;
}> {
  const gmailService = new GmailService(kgEntityService, kgSettingsService);
  await gmailService.initialize();
  logger.info('GmailService initialized (KG-compatible)');

  const linkedinService = new LinkedInService(kgEntityService, kgSettingsService);
  await linkedinService.initialize();
  logger.info('LinkedInService initialized (KG-compatible)');

  const opikService = new OpikService(kgEntityService, kgSettingsService);
  await opikService.initialize();
  logger.info('OpikService initialized (KG-compatible)');

  const postHogService = new PostHogService(kgEntityService, kgSettingsService);
  await postHogService.initialize();
  logger.info('PostHogService initialized (KG-compatible)');

  // Initialize DeduplicationService for Apple Contacts duplicate detection
  const deduplicationService = new DeduplicationService(db as any, {
    entityConfigs: {
      Contact: {
        defaultThreshold: 0.8,
        useBlocking: true,
        maxCandidates: 1000,
      },
      Company: {
        defaultThreshold: 0.85,
        useBlocking: true,
        maxCandidates: 1000,
      },
    },
    globalDefaultThreshold: 0.8,
    enableEvents: true,
  });
  await deduplicationService.initialize();
  logger.info('DeduplicationService initialized (for Apple Contacts sync)');

  const appleSyncService = new AppleContactsSyncService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    transactionManager,
    deduplicationService,  // Pass deduplication service
    new PlatformChecker()
  );
  await appleSyncService.initialize();
  logger.info('AppleContactsSyncService initialized (KG-compatible, with deduplication)');

  return { gmailService, linkedinService, opikService, postHogService, appleSyncService, deduplicationService };
}

/**
 * Create the Services object with all initialized services
 */
function createServicesObject(
  db: MainDatabaseService,
  kgEntityService: EntityService,
  kgRelationshipService: RelationshipService,
  kgSearchService: SearchService,
  kgIntelligenceService: IntelligenceService,
  kgWorkflowService: WorkflowService,
  kgEntityMergeService: EntityMergeService,
  kgContactWorkflowService: ContactWorkflowService,
  kgContactRelationService: ContactRelationService,
  kgSettingsService: SettingsService,
  kgUserService: UserService,
  gmailService: GmailService,
  linkedinService: LinkedInService,
  opikService: OpikService,
  postHogService: PostHogService,
  appleSyncService: AppleContactsSyncService,
  deduplicationService: DeduplicationService,
  csvParserService: CSVParserService,
  columnMappingService: ColumnMappingService,
  duplicateDetectionService: DuplicateDetectionService,
  bulkImportService: BulkImportService,
  validationService: ValidationService
): Services {
  return {
    // Core Infrastructure
    db: db as any,
    opikService: opikService as any,

    // THE 7 CORE KNOWLEDGE GRAPH SERVICES
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    kgWorkflowService,
    kgEntityMergeService,
    kgContactWorkflowService,
    kgContactRelationService,
    kgSettingsService,
    kgUserService,

    // INTEGRATION SERVICES
    appleSyncService: appleSyncService as any,
    postHogAnalyticsService: postHogService as any,
    gmailService: gmailService as any,
    linkedInService: linkedinService as any,
    analyticsService: null, // TODO: Migrate to KG-based analytics
    connectorAnalytics: null, // TODO: Migrate connector analytics

    // VALIDATION SERVICE
    validationService: validationService as any,

    // CSV IMPORT SERVICES
    csvParserService: csvParserService as any,
    columnMappingService: columnMappingService as any,
    duplicateDetectionService: duplicateDetectionService as any,
    bulkImportService: bulkImportService as any,
    entityService: kgEntityService as any, // Alias for backward compatibility
  } as Services;
}

/**
 * Initialize ONLY the 7 core Knowledge Graph services
 */
export async function initializeServices(): Promise<Services> {
  if (isInitializing) {
    logger.info('KG services are already initializing, waiting...');
    while (isInitializing) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return services!;
  }

  if (initializationComplete && services) {
    logger.info('KG services already initialized');
    return services;
  }

  isInitializing = true;

  try {
    logger.info('Starting Knowledge Graph service initialization...');

    // Phase 1: AI config and database
    initializeAIConfig();
    logger.info('AI configuration initialized');

    const db = new MainDatabaseService(paths.dbPath);
    await db.initialize();
    logger.info('Database initialized', { path: paths.dbPath });

    // Phase 2: Supporting services
    const { transactionManager, validationService, htmlParserService, structuredOutputValidator } =
      await initializeDatabaseAndSupport(db);

    // Phase 3: Core KG services
    const { kgEntityService, kgRelationshipService, kgSearchService } =
      await initializeCoreKgServices(db);

    // Phase 4: Intelligence services
    const { transformersService, entityEmbeddingService, kgIntelligenceService, repositoryManager } = await initializeIntelligenceServices(
      db,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      htmlParserService,
      structuredOutputValidator
    );

    // Phase 4.5: Inject EntityEmbeddingService into EntityService (after initialization)
    // Use proper setter method instead of direct property assignment
    if (typeof (kgEntityService as any).setEntityEmbeddingService === 'function') {
      (kgEntityService as any).setEntityEmbeddingService(entityEmbeddingService);
    } else {
      // Fallback for EntityServiceFacade (doesn't have setter yet)
      (kgEntityService as any).entityEmbeddingService = entityEmbeddingService;
      logger.info('EntityEmbeddingService injected into EntityService (fallback mode)');
    }

    // Phase 5: User services
    const { kgSettingsService, kgUserService } = await initializeUserServices(
      db,
      kgEntityService,
      transactionManager
    );

    // Phase 6: Integration services (includes DeduplicationService for Apple Contacts)
    const { gmailService, linkedinService, opikService, postHogService, appleSyncService, deduplicationService } =
      await initializeIntegrationServices(
        kgEntityService,
        kgRelationshipService,
        kgSearchService,
        kgSettingsService,
        transactionManager,
        db
      );

    // Phase 7: Workflow services (after opikService)
    const { kgWorkflowService, kgEntityMergeService, kgContactWorkflowService, kgContactRelationService } =
      await initializeWorkflowServices(
        db,
        kgEntityService,
        kgRelationshipService,
        kgSearchService,
        kgIntelligenceService,
        transactionManager,
        validationService,
        opikService
      );

    // Phase 7.5: CSV Import services
    const { csvParserService, columnMappingService, duplicateDetectionService, bulkImportService } =
      await initializeCSVImportServices(
        db,
        repositoryManager,
        kgEntityService,
        kgRelationshipService,
        kgSearchService,
        validationService,
        transactionManager
      );

    // Phase 8: Create services object
    services = createServicesObject(
      db,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      kgIntelligenceService,
      kgWorkflowService,
      kgEntityMergeService,
      kgContactWorkflowService,
      kgContactRelationService,
      kgSettingsService,
      kgUserService,
      gmailService,
      linkedinService,
      opikService,
      postHogService,
      appleSyncService,
      deduplicationService,
      csvParserService,
      columnMappingService,
      duplicateDetectionService,
      bulkImportService,
      validationService
    );

    initializationComplete = true;
    logger.info(
      'Knowledge Graph services initialized successfully - TRUE KG-first architecture active'
    );
    logger.info('Legacy services are null - only KG services are active');

    return services;
  } catch (error) {
    logError('Failed to initialize KG services:', error);
    showErrorDialog(
      'Service Initialization Failed',
      'Failed to initialize Knowledge Graph services. The application will now exit.'
    );
    app.quit();
    throw error;
  } finally {
    isInitializing = false;
  }
}

/**
 * Get initialized services
 */
export function getServices(): Services | null {
  if (!initializationComplete || !services) {
    logger.warn('Attempted to get services before KG initialization');
    return null;
  }
  return services;
}

/**
 * Shutdown integration services (PostHog, Opik)
 */
async function shutdownIntegrationServices(services: Services): Promise<void> {
  if (services.postHogAnalyticsService && typeof services.postHogAnalyticsService.flush === 'function') {
    await services.postHogAnalyticsService.flush();
  }
  if (services.opikService && typeof services.opikService.flush === 'function') {
    await services.opikService.flush();
  }
}

/**
 * Shutdown Knowledge Graph services in reverse dependency order
 */
async function shutdownKgServices(services: Services): Promise<void> {
  // WorkflowService depends on Entity, Relationship, Search, Intelligence
  if (services.kgWorkflowService) {
    await services.kgWorkflowService.shutdown();
  }

  // IntelligenceService depends on Entity, Relationship, Search
  if (services.kgIntelligenceService) {
    await services.kgIntelligenceService.shutdown();
  }

  // UserService depends on Entity, Settings
  if (services.kgUserService) {
    await services.kgUserService.shutdown();
  }

  // SettingsService depends on Entity
  if (services.kgSettingsService) {
    await services.kgSettingsService.shutdown();
  }

  // SearchService depends on DB
  if (services.kgSearchService) {
    await services.kgSearchService.shutdown();
  }

  // RelationshipService depends on DB
  if (services.kgRelationshipService) {
    await services.kgRelationshipService.shutdown();
  }

  // EntityService depends on DB
  if (services.kgEntityService) {
    await services.kgEntityService.shutdown();
  }
}

/**
 * Shutdown database and clear service state
 */
async function shutdownDatabase(services: Services): Promise<void> {
  if (services.db && typeof (services.db as any).close === 'function') {
    await (services.db as any).close();
  }
}

/**
 * Shutdown all KG services
 */
export async function shutdownServices(): Promise<void> {
  if (!services) {
    logger.info('No KG services to shutdown');
    return;
  }

  logger.info('Shutting down Knowledge Graph services...');

  try {
    // Phase 1: Shutdown integration services (depend on KG services)
    await shutdownIntegrationServices(services);

    // Phase 2: Shutdown KG services in reverse dependency order
    await shutdownKgServices(services);

    // Phase 3: Shutdown database
    await shutdownDatabase(services);

    // Phase 4: Clear state
    services = null;
    initializationComplete = false;

    logger.info('Knowledge Graph services shutdown complete');
  } catch (error) {
    logError('Error during KG service shutdown:', error);
  }
}

/**
 * Get service manager status
 */
export function getServiceManagerStatus(): {
  initialized: boolean;
  services: string[];
} {
  return {
    initialized: initializationComplete,
    services: services
      ? Object.keys(services).filter(
          (key) => services![key as keyof Services] !== null
        )
      : [],
  };
}

// Re-export for backward compatibility
export const serviceManager = {
  initializeServices,
  getServices,
  shutdownServices,
  getServiceManagerStatus,
};
