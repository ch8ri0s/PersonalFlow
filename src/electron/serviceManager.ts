import { app } from 'electron';
import { join } from 'path';
import { logger } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import {
  Services,
  DatabaseService as DatabaseServiceType,
  SettingsService as SettingsServiceType,
  ContactService as ContactServiceType,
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

// Global references to service instances
let db: DatabaseServiceType | null = null;
let settingsService: SettingsServiceType | null = null;
let contactService: ContactServiceType | null = null;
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
      logger.error('Database initialization failed:', { error: errorMessage });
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
      logger.error('Settings service initialization failed:', { error: errorMessage });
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
      logger.error('User service initialization failed:', error);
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
      logger.error('Organization service initialization failed:', error);
      throw error;
    }

    // 5) Contact
    progress(50, 'Initializing contact service');
    try {
      if (!db) throw new Error('Database not initialized');
      contactService = new ContactService(db);
      await contactService.initialize();
      if (!contactService) {
        throw new Error('Contact service failed to initialize');
      }
      logger.info('Contact service initialized');
    } catch (error) {
      logger.error('Contact service initialization failed:', error);
      throw error;
    }

    // Verify core services are ready before continuing
    const coreServices = {
      db,
      settingsService,
      userService,
      organizationService,
      contactService
    };

    const missingCoreServices = Object.entries(coreServices)
      .filter(([_, service]) => !service)
      .map(([name]) => name);

    if (missingCoreServices.length > 0) {
      throw new Error(`Core services not initialized: ${missingCoreServices.join(', ')}`);
    }

    // Continue with optional services...
    // 6) Transformers (optional)
    progress(60, 'Initializing transformers service');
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

    // 7) AI
    progress(65, 'Initializing AI service');
    try {
      if (!settingsService) throw new Error('Required services not initialized');
      aiService = new AIService(settingsService, transformersService || null);
      await aiService.initialize();
      logger.info('AI service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('AI service initialization failed, continuing without AI:', { message: err.message, stack: err.stack });
    }

    // 8) Sync
    progress(70, 'Initializing sync service');
    try {
      if (!settingsService || !db) throw new Error('Required services not initialized');
      syncService = new SyncService(db, settingsService);
      await syncService.initialize();
      logger.info('Sync service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('Sync service initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // 9) LinkedIn
    progress(75, 'Initializing LinkedIn service');
    try {
      if (!settingsService || !contactService) throw new Error('Required services not initialized');
      linkedInService = new LinkedInService(settingsService, contactService);
      await linkedInService.initialize();
      logger.info('LinkedIn service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('LinkedIn service initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // 10) LinkedIn Credentials Service
    progress(77, 'Initializing LinkedIn credentials service');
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
        progress: 80,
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
        progress: 85,
        init: async () => {
          if (!settingsService) throw new Error('Required services not initialized');
          paymentService = new PaymentService(settingsService);
          await paymentService.initialize();
          logger.info('Payment service initialized');
        }
      },
      {
        name: 'Reporting',
        progress: 90,
        init: async () => {
          if (!db || !contactService) throw new Error('Required services not initialized');
          reportingService = new ReportingService(db, contactService);
          await reportingService.initialize();
          logger.info('Reporting service initialized');
        }
      },
      {
        name: 'Agent Manager',
        progress: 95,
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
    'syncService',
    'aiService',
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

  return {
    db,
    settingsService,
    contactService,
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
    companyTrackingService
  };
}

export class ServiceManager {
  private services: Services = {
    db: null,
    settingsService: null,
    contactService: null,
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
    contactEnhancementService: null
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
