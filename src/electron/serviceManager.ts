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

// Progress helper for initialization
const progress = (percent: number, message: string) =>
  sendProgressUpdate('init-progress', percent, message);

/**
 * Initialize all services required by the application
 */
export async function initializeServices(): Promise<boolean> {
  try {
    // 0) Ensure database consistency (.db to .sqlite migration if needed)
    progress(5, 'Checking database consistency');
    const dbConsistent = await ensureDatabaseConsistency();
    if (!dbConsistent) {
      logger.warn('Database consistency check failed, proceeding with caution');
    }

    // 1) Database - now using async getInstance
    progress(10, 'Initializing database');
    try {
      db = await DatabaseService.getInstance();
      const userDataPath = app.getPath('userData');
      
      // Always use database.sqlite going forward
      db.setDatabasePaths(
        join(userDataPath, 'database.sqlite'),
        join(userDataPath, '.key')
      );
      
      await db.initialize();
    } catch (dbError: any) {
      logger.error('Database initialization failed:', { 
        message: dbError.message || String(dbError)
      });
      throw new Error(`Database initialization failed: ${dbError.message || String(dbError)}`);
    }

    // Verify database connection before proceeding
    if (!db.isConnected()) {
      throw new Error('Database failed to connect after initialization');
    }

    // 2) Settings
    progress(20, 'Initializing settings service');
    try {
      settingsService = new SettingsService(db);
      await settingsService.initialize();
    } catch (error) {
      logger.error('Settings service initialization failed:', error);
      throw error;
    }

    // 3) User
    progress(30, 'Initializing user service');
    try {
      userService = new UserService(db, settingsService);
      await userService.initialize();
    } catch (error) {
      logger.error('User service initialization failed:', error);
      throw error;
    }

    // 4) Organization
    progress(40, 'Initializing organization service');
    try {
      organizationService = new OrganizationService(db);
      await organizationService.initialize();
    } catch (error) {
      logger.error('Organization service initialization failed:', error);
      throw error;
    }

    // 5) Contact
    progress(50, 'Initializing contact service');
    try {
      contactService = new ContactService(db);
      await contactService.initialize();
    } catch (error) {
      logger.error('Contact service initialization failed:', error);
      throw error;
    }

    // 6) AI
    progress(60, 'Initializing AI service');
    aiService = new AIService(settingsService);
    await aiService.initialize();

    // 7) Transformers (optional)
    const useLocal = (await settingsService.get('ai.useLocalModels')) || false;
    if (useLocal) {
      progress(65, 'Initializing transformers service');
      transformersService = new TransformersService({
        cacheDir: join(userDataPath, 'models'),
        useLocalModels: useLocal,
        modelName:
          (await settingsService.get('ai.localModelName')) ||
          'Xenova/all-MiniLM-L6-v2',
      });
      await transformersService.initialize();
    }

    // 8) Sync
    progress(75, 'Initializing sync service');
    syncService = new SyncService(db, settingsService);
    await syncService.initialize();

    // 9) LinkedIn
    progress(85, 'Initializing LinkedIn service');
    linkedInService = new LinkedInService(settingsService, contactService);
    await linkedInService.initialize();

    // 10) Payment
    progress(90, 'Initializing payment service');
    paymentService = new PaymentService(settingsService);
    await paymentService.initialize();

    // 11) Reporting
    progress(95, 'Initializing reporting service');
    reportingService = new ReportingService(db, contactService);
    await reportingService.initialize();

    // 12) Agent Manager
    progress(98, 'Initializing agent manager');
    agentManager = new AgentManager(getServices());
    await agentManager.initialize();

    progress(100, 'All services initialized');
    logger.info('All services initialized successfully');
    return true;
  } catch (error) {
    logger.error('Service initialization failed:', error);
    showErrorDialog('Service Initialization Error', 
      'Failed to initialize application services. Please restart the application.');
    return false;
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
    agentManager
  };
}
