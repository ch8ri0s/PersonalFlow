/**
 * Knowledge Graph Service Manager - TRUE KG-first Architecture
 *
 * Initializes ONLY the 7 core Knowledge Graph services.
 * No more legacy relational services.
 */

import { app } from 'electron';
import { logger, logError } from '../utils/logger';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/services';
import { MainDatabaseService } from '../main/db/MainDatabaseService';

// Import ONLY the 7 core KG services
import { EntityService } from '../services/kg/EntityService';
import { RelationshipService } from '../services/kg/RelationshipService';
import { SearchService } from '../services/kg/SearchService';
import { IntelligenceService } from '../services/kg/IntelligenceService';
import { WorkflowService } from '../services/kg/WorkflowService';
import { SettingsService } from '../services/kg/SettingsService';
import { UserService } from '../services/kg/UserService';

// Supporting services
import { TransactionManager } from '../services/kg/TransactionManager';
import { ValidationService } from '../services/kg/ValidationService';
import { TransformersService } from '../services/kg/TransformersService';
import { HTMLParserService } from '../services/kg/HTMLParserService';
import { StructuredOutputValidator } from '../services/kg/StructuredOutputValidator';

// LinkedIn OAuth services
import { LinkedInAuthenticationService } from '../services/linkedin/LinkedInAuthenticationService';
import { LinkedInSessionService } from '../services/linkedin/LinkedInSessionService';

// Gmail OAuth services
import { GmailAuthenticationService } from '../services/gmail/GmailAuthenticationService';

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

    // Initialize database
    const dbPath = path.join(app.getPath('userData'), 'database.sqlite');
    const db = new MainDatabaseService();
    await db.initialize();
    logger.info('Database initialized');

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

    const kgSettingsService = new SettingsService(db as any, kgEntityService);
    await kgSettingsService.initialize();
    logger.info('SettingsService initialized');

    const kgUserService = new UserService(
      db as any,
      kgEntityService,
      kgSettingsService
    );
    await kgUserService.initialize();
    logger.info('UserService initialized');

    // Initialize LinkedIn OAuth services
    let linkedInAuthService: LinkedInAuthenticationService | undefined;
    let linkedInSessionService: LinkedInSessionService | undefined;

    try {
      linkedInAuthService = new LinkedInAuthenticationService();
      await linkedInAuthService.initialize();
      logger.info('LinkedInAuthenticationService initialized');

      linkedInSessionService = new LinkedInSessionService();
      await linkedInSessionService.initialize();
      logger.info('LinkedInSessionService initialized');
    } catch (error) {
      logger.warn('Failed to initialize LinkedIn OAuth services - OAuth will not be available', { error });
      linkedInAuthService = undefined;
      linkedInSessionService = undefined;
    }

    // Initialize Gmail OAuth service
    let gmailAuthService: GmailAuthenticationService | undefined;

    try {
      gmailAuthService = new GmailAuthenticationService();
      await gmailAuthService.initialize();
      logger.info('GmailAuthenticationService initialized');
    } catch (error) {
      logger.warn('Failed to initialize Gmail OAuth service - Gmail OAuth will not be available', { error });
      gmailAuthService = undefined;
    }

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
      postHogAnalyticsService: null,
      gmailService: null,
      biometricAuthenticationService: null,
      relationshipIntelligenceService: null,
      opikService: null,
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
      kgSettingsService,
      kgUserService,

      // LinkedIn OAuth Services
      linkedInAuthService: linkedInAuthService || null,
      linkedInSessionService: linkedInSessionService || null,

      // Gmail OAuth Service
      gmailAuthService: gmailAuthService || null,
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
 * Shutdown all KG services
 */
export async function shutdownServices(): Promise<void> {
  if (!services) {
    logger.info('No KG services to shutdown');
    return;
  }

  logger.info('Shutting down Knowledge Graph services...');

  try {
    // Shutdown the 7 core KG services
    if (services.kgUserService) {
      await services.kgUserService.shutdown();
    }
    if (services.kgSettingsService) {
      await services.kgSettingsService.shutdown();
    }
    if (services.kgWorkflowService) {
      await services.kgWorkflowService.shutdown();
    }
    if (services.kgIntelligenceService) {
      await services.kgIntelligenceService.shutdown();
    }
    if (services.kgSearchService) {
      await services.kgSearchService.shutdown();
    }
    if (services.kgRelationshipService) {
      await services.kgRelationshipService.shutdown();
    }
    if (services.kgEntityService) {
      await services.kgEntityService.shutdown();
    }

    // Shutdown database last
    if (services.db && typeof (services.db as any).close === 'function') {
      await (services.db as any).close();
    }

    // Clear services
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
