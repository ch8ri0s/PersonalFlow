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
import { EntityService } from '../services/kg/EntityService';
import { RelationshipService } from '../services/kg/RelationshipService';
import { SearchService } from '../services/kg/SearchService';
import { IntelligenceService } from '../services/kg/IntelligenceService';
import { WorkflowService } from '../services/kg/WorkflowService';
import { SettingsService } from '../services/kg/SettingsService';
import { UserService } from '../services/kg/UserService';

// Workflow-specific services (SOLID principle)
import { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';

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
import { PlatformChecker } from '../utils/PlatformChecker';

import path from 'path';
import { initializeAIConfig } from '../config/ai.config';

// Service instances
let services: Services | null = null;
let isInitializing = false;
let initializationComplete = false;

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

    // Initialize AI configuration first
    initializeAIConfig();
    logger.info('AI configuration initialized');

    // Initialize database using canonical path from appSetup
    const db = new MainDatabaseService(paths.dbPath);
    await db.initialize();
    logger.info('Database initialized', { path: paths.dbPath });

    // Initialize transaction manager and validation service
    const transactionManager = new TransactionManager(db as any);
    const validationService = new ValidationService();

    // Initialize HTML parser and structured output validator
    const htmlParserService = new HTMLParserService();
    await htmlParserService.initialize();
    logger.info('HTMLParserService initialized');

    const structuredOutputValidator = new StructuredOutputValidator();
    await structuredOutputValidator.initialize();
    logger.info('StructuredOutputValidator initialized');

    // Initialize the 7 core KG services with correct constructor parameters
    const kgEntityService = new EntityService(db as any);
    await kgEntityService.initialize();
    logger.info('EntityService initialized');

    const kgRelationshipService = new RelationshipService(db as any);
    await kgRelationshipService.initialize();
    logger.info('RelationshipService initialized');

    const kgSearchService = new SearchService(db as any);
    await kgSearchService.initialize();
    logger.info('SearchService initialized');

    // Initialize TransformersService with upgraded models
    const transformersService = new TransformersService(db as any, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      textModel: 'Xenova/flan-t5-base',
      cacheModels: true,
      modelsPath: path.join(app.getPath('userData'), 'models'),
    });
    await transformersService.initialize();
    logger.info(
      'TransformersService initialized with upgraded Flan-T5-base model'
    );

    const kgIntelligenceService = new IntelligenceService(
      db as any,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      transformersService,
      htmlParserService,
      structuredOutputValidator
    );
    await kgIntelligenceService.initialize();
    logger.info('IntelligenceService initialized');

    const kgWorkflowService = new WorkflowService(
      db as any,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      kgIntelligenceService
    );
    await kgWorkflowService.initialize();
    logger.info('WorkflowService initialized');

    // Initialize EntityMergeService (workflow-specific service following SOLID)
    const kgEntityMergeService = new EntityMergeService(
      db as any,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      transactionManager
    );
    await kgEntityMergeService.initialize();
    logger.info('EntityMergeService initialized');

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

    // Initialize integration services (KG-compatible)
    const gmailService = new GmailService(kgEntityService, kgSettingsService);
    await gmailService.initialize();
    logger.info('GmailService initialized (KG-compatible)');

    const linkedinService = new LinkedInService(kgEntityService, kgSettingsService);
    await linkedinService.initialize();
    logger.info('LinkedInService initialized (KG-compatible)');

    const opikService = new OpikService(kgEntityService, kgSettingsService);
    await opikService.initialize();
    logger.info('OpikService initialized (KG-compatible)');

    // Initialize ContactWorkflowService (workflow-specific service following SOLID)
    // Must be initialized after OpikService since it depends on it
    const kgContactWorkflowService = new ContactWorkflowService(
      db as any,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      validationService,
      transactionManager,
      opikService
    );
    await kgContactWorkflowService.initialize();
    logger.info('ContactWorkflowService initialized');

    const postHogService = new PostHogService(kgEntityService, kgSettingsService);
    await postHogService.initialize();
    logger.info('PostHogService initialized (KG-compatible)');

    // Initialize Apple Contacts Sync Service (KG-compatible)
    const appleSyncService = new AppleContactsSyncService(
      db as any,
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      transactionManager,
      new PlatformChecker()
    );
    await appleSyncService.initialize();
    logger.info('AppleContactsSyncService initialized (KG-compatible)');

    // Create the services object with ONLY KG services
    services = {
      db: db as any,

      // Legacy service fields (kept as null to avoid breaking existing code)
      settingsService: null,
      userService: null,
      contactService: null,
      knowledgeGraphService: null,
      aiService: null,
      syncService: null,
      publicLinkedInScraperService: null,
      paymentService: null,
      reportingService: null,
      transformersService: null,
      agentManager: null,
      contactEnhancementService: null,
      contactIntelligenceService: null,
      analyticsService: null,
      postHogAnalyticsService: postHogService as any,
      gmailService: gmailService as any,
      linkedInService: linkedinService as any,
      biometricAuthenticationService: null,
      relationshipIntelligenceService: null,
      opikService: opikService as any,
      promptManager: null,
      companyService: null,
      companyExtractionService: null,
      companyDeduplicationService: null,
      contactCreationMonitoringService: null,
      embeddingsService: null,
      vectorStoreService: null,
      contactVectorDeduplicationService: null,
      contactDeduplicationService: null,
      contactWorkflowOrchestrator: null,
      secureStorageService: null,
      reminderService: null,
      taggingService: null,
      companyIntelligenceService: null,
      relationshipService: null,

      // The 7 CORE Knowledge Graph Services - THE ONLY SERVICES THAT MATTER
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      kgIntelligenceService,
      kgWorkflowService,
      kgEntityMergeService,
      kgContactWorkflowService,
      kgSettingsService,
      kgUserService,

      // Integration service
      appleSyncService: appleSyncService as any,
    } as Services;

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
