import { app } from 'electron';
import { join } from 'path';
import { logger, logError } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import {
  Services,
  DatabaseService as DatabaseServiceType,
  SettingsService as SettingsServiceType,
  ContactService as ContactServiceType,
  KnowledgeGraphService as KnowledgeGraphServiceType,
  AIService as AIServiceType,
  SyncService as SyncServiceType,
  LinkedInService as LinkedInServiceType,
  LinkedInScraperService as LinkedInScraperServiceType,
  PaymentService as PaymentServiceType,
  ReportingService as ReportingServiceType,
  UserService as UserServiceType,
  OrganizationService as OrganizationServiceType,
  TransformersService as TransformersServiceType,
  AgentManager as AgentManagerType,
  ContactEnhancementService as ContactEnhancementServiceType
} from '../types/services';
import { ensureDatabaseConsistency } from '../utils/ensureDatabaseConsistency';

// Statically import all core service classes
import DatabaseService from '../services/DatabaseService';
import SettingsService from '../services/SettingsService';
import UserService from '../services/UserService';
import OrganizationService from '../services/OrganizationService';
import ContactService from '../services/ContactService';
import { EnhancedContactService } from '../services/EnhancedContactService';
import KnowledgeGraphService from '../services/KnowledgeGraphService';
import AIService from '../services/AIService';
import SyncService from '../services/SyncService';
import LinkedInScraperService from '../services/LinkedInScraperService';
import { EnhancedLinkedInScraperService } from '../services/EnhancedLinkedInScraperService';
import PaymentService from '../services/PaymentService';
import ReportingService from '../services/ReportingService';
import TransformersService from '../services/TransformersService';
import AgentManager from '../services/agents/AgentManager';
import { ContactEnhancementService } from '../services/ContactEnhancementService';
import { CompanyTrackingService } from '../services/CompanyTrackingService';
import LinkedInService from '../services/LinkedInService';
import { LinkedInCredentialsService } from '../services/LinkedInCredentialsService';
import { GmailService } from '../main/services/gmailService';
import { AnalyticsService } from '../services/AnalyticsService';

// Global references to service instances
let db: DatabaseServiceType | null = null;
let settingsService: SettingsServiceType | null = null;
let originalContactService: ContactService | null = null; // Original ContactService
let contactService: ContactServiceType | null = null; // Enhanced ContactService
let knowledgeGraphService: KnowledgeGraphServiceType | null = null;
let aiService: AIServiceType | null = null;
let syncService: SyncServiceType | null = null;
let linkedInService: LinkedInServiceType | null = null;
let linkedInScraperService: LinkedInScraperServiceType | null = null;
let linkedInCredentialsService: LinkedInCredentialsService | null = null;
let paymentService: PaymentServiceType | null = null;
let reportingService: ReportingServiceType | null = null;
let userService: UserServiceType | null = null;
let organizationService: OrganizationServiceType | null = null;
let transformersService: TransformersServiceType | null = null;
let agentManager: AgentManagerType | null = null;
let contactEnhancementService: ContactEnhancementServiceType | null = null;
let companyTrackingService: CompanyTrackingService | null = null;
let gmailService: GmailService | null = null;
let analyticsService: AnalyticsService | null = null;

// Progress helper for initialization
const progress = (percent: number, message: string) =>
  sendProgressUpdate('init-progress', percent, message);

/**
 * Initialize all services required by the application
 */
export async function initializeServices(): Promise<boolean> {
  const userDataPath = app.getPath('userData');
  
  try {
    // 0) Ensure database consistency (.db to .sqlite migration if needed)
    progress(5, 'Checking database consistency');
    const dbConsistent = await ensureDatabaseConsistency();
    if (!dbConsistent) {
      throw new Error('Database consistency check failed');
    }

    // 1) Database - now using async getInstance
    progress(10, 'Initializing database');
    try {
      db = await DatabaseService.getInstance();
      if (!db) {
        throw new Error('Failed to get database instance');
      }
      
      await db.initialize();
      
      // Verify database connection
      if (!db.isConnected()) {
        throw new Error('Database failed to connect after initialization');
      }
      
      logger.info('Database initialized and connected successfully');
    } catch (dbError) {
      const errorMessage = dbError instanceof Error ? dbError.message : String(dbError);
      logError('Database initialization failed:', { error: errorMessage });
      throw new Error(`Database initialization failed: ${errorMessage}`);
    }

    // 2) Settings
    progress(20, 'Initializing settings service');
    try {
      if (!db) throw new Error('Database not initialized');
      settingsService = new SettingsService(db);
      await settingsService.initialize();
      if (!settingsService) {
        throw new Error('Settings service failed to initialize');
      }
      logger.info('Settings service initialized');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logError('Settings service initialization failed:', { error: errorMessage });
      throw error;
    }

    // 3) User
    progress(30, 'Initializing user service');
    try {
      if (!db || !settingsService) throw new Error('Required services not initialized');
      userService = new UserService(db, settingsService);
      await userService.initialize();
      if (!userService) {
        throw new Error('User service failed to initialize');
      }
      logger.info('User service initialized');
    } catch (error) {
      logError('User service initialization failed:', error);
      throw error;
    }

    // 4) Organization
    progress(40, 'Initializing organization service');
    try {
      if (!db) throw new Error('Database not initialized');
      organizationService = new OrganizationService(db);
      await organizationService.initialize();
      if (!organizationService) {
        throw new Error('Organization service failed to initialize');
      }
      logger.info('Organization service initialized');
    } catch (error) {
      logError('Organization service initialization failed:', error);
      throw error;
    }

    // 5) Contact Service (Original)
    progress(50, 'Initializing contact service');
    try {
      if (!db) throw new Error('Database not initialized');
      originalContactService = new ContactService(db);
      await originalContactService.initialize();
      if (!originalContactService) {
        throw new Error('Original contact service failed to initialize');
      }
      logger.info('Original contact service initialized');
    } catch (error) {
      logError('Original contact service initialization failed:', error);
      throw error;
    }

    // 6) Knowledge Graph (Optional - requires migration)
    progress(55, 'Initializing knowledge graph service');
    try {
      if (!db) throw new Error('Database not initialized');
      knowledgeGraphService = new KnowledgeGraphService(db);
      await knowledgeGraphService.initialize();
      if (!knowledgeGraphService) {
        throw new Error('Knowledge graph service failed to initialize');
      }
      logger.info('Knowledge graph service initialized');
    } catch (error) {
      logger.warn('Knowledge graph service initialization failed:', error);
      logger.warn('Knowledge graph tables may not exist yet. Run migrations to enable knowledge graph features.');
      // Don't throw - make it optional so the app can still start
      knowledgeGraphService = null;
    }

    // 7) Enhanced Contact Service (Wraps original with knowledge graph capabilities)
    progress(58, 'Initializing enhanced contact service');
    try {
      if (!originalContactService) {
        throw new Error('Original contact service not initialized');
      }
      
      // Only create enhanced service if knowledge graph is available
      if (knowledgeGraphService) {
        // Create enhanced contact service that wraps the original
        const enhancedContactService = new EnhancedContactService(
          originalContactService,
          knowledgeGraphService,
          { autoCreateEntities: true } // Enable automatic entity creation
        );
        
        await enhancedContactService.initialize();
        contactService = enhancedContactService as any; // Type assertion for compatibility
        
        logger.info('Enhanced contact service initialized with automatic knowledge graph integration');
      } else {
        // Fall back to original contact service if knowledge graph is not available
        logger.warn('Knowledge graph service not available - using original contact service');
        contactService = originalContactService as any;
      }
      
    } catch (error) {
      logError('Enhanced contact service initialization failed:', error);
      
      // Fall back to original contact service if enhanced service fails
      logger.warn('Falling back to original contact service');
      contactService = originalContactService as any;
      
      if (!contactService) {
        throw error;
      }
    }

    // Verify core services are ready before continuing
    const coreServices = {
      db,
      settingsService,
      userService,
      organizationService,
      contactService
      // Note: knowledgeGraphService is optional and not required for app startup
    };

    const missingCoreServices = Object.entries(coreServices)
      .filter(([_, service]) => !service)
      .map(([name]) => name);

    if (missingCoreServices.length > 0) {
      throw new Error(`Core services not initialized: ${missingCoreServices.join(', ')}`);
    }

    // Continue with optional services...
    // 8) Transformers (optional)
    progress(62, 'Initializing transformers service');
    try {
      transformersService = new TransformersService({
        cacheDir: join(userDataPath, 'models'),
        useLocalModels: true,
        modelName: 'Xenova/distilgpt2'
      });
      await transformersService.initialize();
      logger.info('Transformers service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('Transformers service initialization failed, continuing without transformers:', { message: err.message, stack: err.stack });
    }

    // 9) AI
    progress(67, 'Initializing AI service');
    try {
      if (!settingsService) throw new Error('Required services not initialized');
      aiService = new AIService(settingsService, transformersService || null);
      await aiService.initialize();
      logger.info('AI service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('AI service initialization failed, continuing without AI:', { message: err.message, stack: err.stack });
    }

    // 10) Sync
    progress(72, 'Initializing sync service');
    try {
      if (!settingsService || !db) throw new Error('Required services not initialized');
      syncService = new SyncService(db, settingsService);
      await syncService.initialize();
      logger.info('Sync service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('Sync service initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // 11) LinkedIn
    progress(77, 'Initializing LinkedIn service');
    try {
      if (!settingsService || !contactService) throw new Error('Required services not initialized');
      linkedInService = new LinkedInService(settingsService, contactService);
      await linkedInService.initialize();
      logger.info('LinkedIn service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('LinkedIn service initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // 12) LinkedIn Credentials Service
    progress(79, 'Initializing LinkedIn credentials service');
    try {
      if (!db) throw new Error('Database not initialized');
      linkedInCredentialsService = new LinkedInCredentialsService(db.getRawDatabase());
      logger.info('LinkedIn credentials service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('LinkedIn credentials service initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // Initialize remaining services...
    const remainingServices = [
      {
        name: 'LinkedIn Scraper',
        progress: 82,
        init: async () => {
          if (!settingsService || !db) throw new Error('Required services not initialized');
          // Use Enhanced LinkedIn Scraper Service with debug capabilities
          linkedInScraperService = new EnhancedLinkedInScraperService(settingsService, db.getRawDatabase());
          await linkedInScraperService.initialize();
          logger.info('Enhanced LinkedIn Scraper service initialized with debug capabilities');
        }
      },
      {
        name: 'Payment',
        progress: 87,
        init: async () => {
          if (!settingsService) throw new Error('Required services not initialized');
          paymentService = new PaymentService(settingsService);
          await paymentService.initialize();
          logger.info('Payment service initialized');
        }
      },
      {
        name: 'Reporting',
        progress: 92,
        init: async () => {
          if (!db || !contactService) throw new Error('Required services not initialized');
          reportingService = new ReportingService(db, contactService);
          await reportingService.initialize();
          logger.info('Reporting service initialized');
        }
      },
      {
        name: 'Agent Manager',
        progress: 97,
        init: async () => {
          if (!settingsService) throw new Error('Required services not initialized');
          agentManager = new AgentManager({
            db,
            transformersService,
            contactService,
            linkedInScraperService,
            organizationService
          });
          await agentManager.initialize();
          logger.info('Agent manager initialized');
        }
      },
      {
        name: 'Analytics Service',
        progress: 97,
        init: async () => {
          try {
            if (!settingsService) {
              logger.warn('Settings service not available for analytics');
              return;
            }
            logger.info('Attempting to initialize Analytics service...');
            analyticsService = new AnalyticsService(settingsService);
            await analyticsService.initialize();
            logger.info('Analytics service initialized successfully');
          } catch (error) {
            const err = error as Error;
            logger.warn('Analytics service initialization failed:', { 
              message: err.message, 
              stack: err.stack 
            });
            // Don't throw - analytics is optional
            analyticsService = null;
          }
        }
      },
      {
        name: 'Gmail Service',
        progress: 98,
        init: async () => {
          try {
            logger.info('Attempting to initialize Gmail service...');
            gmailService = new GmailService();
            logger.info('Gmail service constructor completed successfully');
            // Test if the service is properly initialized
            if (gmailService) {
              logger.info('Gmail service initialized and available');
            } else {
              logger.error('Gmail service is null after initialization. Gmail handlers will NOT be registered.');
              logger.error('Check your Gmail OAuth config, credentials, and logs for errors.');
            }
          } catch (error) {
            const err = error as Error;
            logger.error('Gmail service initialization error:', { 
              message: err.message, 
              stack: err.stack 
            });
            logger.error('Gmail service failed to initialize. Gmail handlers will NOT be registered.');
            logger.error('Check your Gmail OAuth config, credentials, and logs for errors.');
            // Don't throw - we want the app to continue without Gmail
            gmailService = null;
          }
        }
      }
    ];

    // Initialize each remaining service
    for (const service of remainingServices) {
      progress(service.progress, `Initializing ${service.name.toLowerCase()} service`);
      try {
        await service.init();
      } catch (error) {
        const err = error as Error;
        logger.warn(`${service.name} service initialization failed, continuing:`, { message: err.message, stack: err.stack });
      }
    }

    // Initialize contact enhancement service if dependencies are available
    if (aiService && linkedInService && contactService) {
      try {
        contactEnhancementService = new ContactEnhancementService(
          aiService,
          linkedInService,
          contactService,
          db
        );
        await contactEnhancementService.initialize();
        logger.info('Contact enhancement service initialized');
      } catch (error) {
        const err = error as Error;
        logger.warn('Contact enhancement service initialization failed:', { message: err.message, stack: err.stack });
      }
    } else {
      logger.warn('Skipping contact enhancement service due to missing dependencies');
    }

    // Initialize company tracking service
    try {
      companyTrackingService = new CompanyTrackingService(db, aiService, transformersService);
      await companyTrackingService.initialize();
      logger.info('Company tracking service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('Company tracking service initialization failed:', { message: err.message, stack: err.stack });
    }

    logger.info('All services initialized successfully');
    return true;
  } catch (error) {
    const err = error as Error;
    logger.error('Service initialization failed:', { message: err.message, stack: err.stack });
    showErrorDialog('Service Initialization Failed', `Failed to initialize services: ${err.message}`);
    return false;
  }
}

/**
 * Shutdown all services in reverse initialization order
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down all services...', {});
  const servicesMap = getServices();
  const shutdownOrder: (keyof Services)[] = [
    'companyTrackingService',
    'contactEnhancementService',
    'transformersService',
    'agentManager',
    'reportingService',
    'paymentService',
    'linkedInScraperService',
    'linkedInCredentialsService',
    'linkedInService',
    'gmailService',
    'analyticsService',
    'syncService',
    'aiService',
    'knowledgeGraphService',
    'contactService',
    'organizationService',
    'userService',
    'settingsService',
    'db',
  ];
  let allSuccessful = true;
  for (const key of shutdownOrder) {
    const svc = servicesMap[key];
    if (svc && typeof svc.shutdown === 'function') {
      try {
        await svc.shutdown();
        logger.info(`${key} service shut down`, {});
      } catch (err: any) {
        logger.error(`Error shutting down ${key}`, { error: err instanceof Error ? err.message : String(err) });
        allSuccessful = false;
      }
    }
  }
  logger.info('All services shutdown complete', {});
  return allSuccessful;
}

/**
 * Get all initialized services
 * @returns {Services} Object containing all service instances
 */
export function getServices(): Services {
  if (!db || !db.isConnected()) {
    throw new Error('Services not properly initialized');
  }

  const services = {
    db,
    settingsService,
    contactService,
    knowledgeGraphService,
    aiService,
    syncService,
    linkedInService,
    linkedInScraperService,
    linkedInCredentialsService,
    paymentService,
    reportingService,
    userService,
    organizationService,
    transformersService,
    agentManager,
    contactEnhancementService,
    companyTrackingService,
    gmailService,
    analyticsService
  };

  // Debug logging for Gmail service
  logger.debug('getServices() called - Gmail service status:', {
    gmailServiceExists: !!gmailService,
    gmailServiceType: typeof gmailService,
    gmailServiceConstructor: gmailService?.constructor.name
  });

  return services;
}

export class ServiceManager {
  private services: Services = {
    db: null,
    settingsService: null,
    contactService: null,
    knowledgeGraphService: null,
    aiService: null,
    syncService: null,
    linkedInService: null,
    linkedInScraperService: null,
    linkedInCredentialsService: null,
    paymentService: null,
    reportingService: null,
    userService: null,
    organizationService: null,
    transformersService: null,
    agentManager: null,
    contactEnhancementService: null,
    gmailService: null
  };

  async initialize() {
    try {
      // Initialize TransformersService first
      const transformersService = new TransformersService({
        modelName: 'Xenova/distilgpt2',
        cacheDir: './ai-models-cache',
        useLocalModels: true
      });
      await transformersService.initialize();
      this.services.transformersService = transformersService;

      // Initialize core services
      this.services.db = await DatabaseService.getInstance();
      this.services.settingsService = new SettingsService(this.services.db);
      await this.services.settingsService.initialize();

      this.services.userService = new UserService(this.services.db, this.services.settingsService);
      await this.services.userService.initialize();

      this.services.contactService = new ContactService(this.services.db);
      await this.services.contactService.initialize();

      this.services.knowledgeGraphService = new KnowledgeGraphService(this.services.db);
      await this.services.knowledgeGraphService.initialize();

      this.services.organizationService = new OrganizationService(this.services.db);
      await this.services.organizationService.initialize();

      this.services.aiService = new AIService(this.services.settingsService, transformersService);
      await this.services.aiService.initialize();

      return this.services;
    } catch (error) {
      logger.error('Error initializing services:', { error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }
}
