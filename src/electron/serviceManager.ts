import { app } from 'electron';
import { join } from 'path';
import { logger } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/serviceManager';
import { ensureDatabaseConsistency } from '../utils/ensureDatabaseConsistency';

// Statically import all core service classes
import DatabaseService from '../services/DatabaseService';
import SettingsService from '../services/SettingsService';
import UserService from '../services/UserService';
import OrganizationService from '../services/OrganizationService';
import ContactService from '../services/ContactService';
import AIService from '../services/AIService';
import SyncService from '../services/SyncService';
import LinkedInService from '../services/LinkedInService';
import PaymentService from '../services/PaymentService';
import ReportingService from '../services/ReportingService';
import TransformersService from '../services/TransformersService';
import AgentManager from '../services/agents/AgentManager';
import { ContactEnhancementService } from '../services/ContactEnhancementService';

// Global references to service instances
let db: DatabaseService | null = null;
let settingsService: SettingsService | null = null;
let contactService: ContactService | null = null;
let aiService: AIService | null = null;
let syncService: SyncService | null = null;
let linkedInService: LinkedInService | null = null;
let paymentService: PaymentService | null = null;
let reportingService: ReportingService | null = null;
let userService: UserService | null = null;
let organizationService: OrganizationService | null = null;
let transformersService: TransformersService | null = null;
let agentManager: AgentManager | null = null;
let contactEnhancementService: ContactEnhancementService | null = null;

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
      
      // Always use database.sqlite going forward
      db.setDatabasePaths(
        join(userDataPath, 'database.sqlite'),
        join(userDataPath, '.key')
      );
      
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
    // 6) AI
    progress(60, 'Initializing AI service');
    try {
      if (!settingsService || !transformersService) throw new Error('Required services not initialized');
      aiService = new AIService(settingsService, transformersService);
      await aiService.initialize();
      logger.info('AI service initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('AI service initialization failed, continuing without AI:', { message: err.message, stack: err.stack });
    }

    // 7) Transformers (optional)
    const useLocal = settingsService && (await settingsService.get('ai.useLocalModels')) || false;
    if (useLocal) {
      progress(65, 'Initializing transformers service');
      try {
        transformersService = new TransformersService({
          cacheDir: join(userDataPath, 'models'),
          useLocalModels: useLocal,
          modelName:
            (settingsService && await settingsService.get('ai.localModelName')) ||
            'Xenova/distilgpt2',
        });
        await transformersService.initialize();
        logger.info('Transformers service initialized');
      } catch (error) {
        const err = error as Error;
        logger.warn('Transformers service initialization failed, continuing without local models:', { message: err.message, stack: err.stack });
      }
    }

    // Initialize remaining services...
    const remainingServices = [
      {
        name: 'Sync',
        progress: 75,
        init: async () => {
          if (!db || !settingsService) throw new Error('Required services not initialized');
          syncService = new SyncService(db, settingsService);
          await syncService.initialize();
        }
      },
      {
        name: 'LinkedIn',
        progress: 85,
        init: async () => {
          if (!settingsService || !contactService) throw new Error('Required services not initialized');
          linkedInService = new LinkedInService(settingsService, contactService);
          await linkedInService.initialize();
        }
      },
      {
        name: 'Payment',
        progress: 90,
        init: async () => {
          if (!settingsService) throw new Error('Settings service not initialized');
          paymentService = new PaymentService(settingsService);
          await paymentService.initialize();
        }
      },
      {
        name: 'Reporting',
        progress: 95,
        init: async () => {
          if (!db || !contactService) throw new Error('Required services not initialized');
          reportingService = new ReportingService(db as DatabaseServiceType, contactService);
          await reportingService.initialize();
        }
      }
    ];

    for (const service of remainingServices) {
      progress(service.progress, `Initializing ${service.name} service`);
      try {
        await service.init();
        logger.info(`${service.name} service initialized`);
      } catch (error) {
        const err = error as Error;
        logger.warn(`${service.name} service initialization failed, continuing:`, { message: err.message, stack: err.stack });
      }
    }

    // Initialize agent manager last since it depends on other services
    progress(98, 'Initializing agent manager');
    try {
      const services = getServices();
      agentManager = new AgentManager(services);
      await agentManager.initialize();
      logger.info('Agent manager initialized');
    } catch (error) {
      const err = error as Error;
      logger.warn('Agent manager initialization failed, continuing:', { message: err.message, stack: err.stack });
    }

    // Initialize contact enhancement service if dependencies are available
    if (aiService && linkedInService && contactService) {
      try {
        contactEnhancementService = new ContactEnhancementService(
          aiService as AIService,
          linkedInService,
          contactService
        );
        await contactEnhancementService.initialize();
        progress(99, 'Contact enhancement service initialized');
        logger.info('Contact enhancement service initialized successfully');
      } catch (error) {
        const err = error as Error;
        logger.warn('Contact enhancement service initialization failed, continuing:', { message: err.message, stack: err.stack });
      }
    } else {
      logger.warn('Skipping contact enhancement service due to missing dependencies');
    }

    progress(100, 'All services initialized');
    logger.info('All services initialized successfully');
    return true;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Service initialization failed:', { error: errorMessage });
    throw error; // Let the main process handle the error
  }
}

/**
 * Shutdown all services in reverse initialization order
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down all services...');
  const servicesMap = getServices();
  const shutdownOrder: (keyof Services)[] = [
    'transformersService',
    'agentManager',
    'reportingService',
    'paymentService',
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
        logger.info(`${key} service shut down`);
      } catch (err: any) {
        logger.error(`Error shutting down ${key}:`, err);
        allSuccessful = false;
      }
    }
  }
  logger.info('All services shutdown complete');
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
    paymentService,
    reportingService,
    userService,
    organizationService,
    transformersService,
    agentManager,
    contactEnhancementService
  };
}

export class ServiceManager {
  private services: Services = {};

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

      // Initialize other services
      this.services.settingsService = new SettingsService();
      this.services.databaseService = new DatabaseService();
      this.services.userService = new UserService(this.services.databaseService);
      this.services.contactService = new ContactService(this.services.databaseService);
      this.services.organizationService = new OrganizationService(this.services.databaseService);
      this.services.aiService = new AIService(this.services.settingsService, transformersService);
      
      // ... rest of service initialization ...

      return this.services;
    } catch (error) {
      logger.error('Error initializing services:', error);
      throw error;
    }
  }

  // ... rest of the class ...
}
