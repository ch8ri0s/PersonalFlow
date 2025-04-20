import { app } from 'electron';
import { join } from 'path';
import { logger } from '../utils/logger';
import { sendProgressUpdate } from './appSetup';
import { showErrorDialog } from './windowManager';
import { Services, TransformersOptions, ServiceInitResult } from '../types/serviceManager';

// Define types for dynamic imports
type TransformersServiceType = any;
type SchemaValidatorType = any;

// Import services
// These will be replaced with dynamic imports to handle potential missing files
let DatabaseService: any = null;
let SettingsService: any = null;
let ContactService: any = null;
let AIService: any = null;
let SyncService: any = null;
let LinkedInService: any = null;
let PaymentService: any = null;
let ReportingService: any = null;
let UserService: any = null;
let OrganizationService: any = null;
let AgentManager: any = null;
let SchemaValidator: SchemaValidatorType = null;

// Global references to service instances
let db: any = null;
let settingsService: any = null;
let contactService: any = null;
let aiService: any = null;
let syncService: any = null;
let linkedInService: any = null;
let paymentService: any = null;
let reportingService: any = null;
let userService: any = null;
let organizationService: any = null;
let transformersService: any = null;
let agentManager: any = null;

/**
 * Initialize all services required by the application
 * @returns {Promise<boolean>} True if all services initialized successfully
 */
export async function initializeServices(): Promise<boolean> {
  const initializationOrder: string[] = [];
  // Declare TransformersService class variable here, initially null
  let TransformersService: TransformersServiceType = null; 
  
  try {
    // Dynamically import all services to handle missing files gracefully
    try {
      // Import service classes
      const dbModule = await import('../services/DatabaseService');
      DatabaseService = dbModule.default;
      
      // Import SchemaValidator class directly without using 'default'
      const schemaValidatorModule = await import('../utils/schemaValidator');
      SchemaValidator = schemaValidatorModule.SchemaValidator;
      
      const settingsModule = await import('../services/SettingsService');
      SettingsService = settingsModule.default;
      
      const userModule = await import('../services/UserService');
      UserService = userModule.default;
      
      const orgModule = await import('../services/OrganizationService');
      OrganizationService = orgModule.default;
      
      const contactModule = await import('../services/ContactService');
      ContactService = contactModule.default;
      
      const aiModule = await import('../services/AIService');
      AIService = aiModule.default;
      
      const syncModule = await import('../services/SyncService');
      SyncService = syncModule.default;
      
      const linkedInModule = await import('../services/LinkedInService');
      LinkedInService = linkedInModule.default;
      
      const paymentModule = await import('../services/PaymentService');
      PaymentService = paymentModule.default;
      
      const reportingModule = await import('../services/ReportingService');
      ReportingService = reportingModule.default;
      
      const agentModule = await import('../services/agents/AgentManager');
      AgentManager = agentModule.default;

    } catch (importError: any) {
      logger.error(`Failed to import service modules: ${importError.message}`);
      // We'll continue and let the initialization of each service handle missing dependencies
    }

    // Define database paths
    const userDataPath = app.getPath('userData');
    const dbPath = join(userDataPath, 'database.sqlite');
    const encryptionKeyPath = join(userDataPath, '.key');

    // Initialize database service using singleton pattern
    if (!DatabaseService) {
      throw new Error('Database service module could not be loaded');
    }
    
    db = DatabaseService.getInstance();
    db.setDatabasePaths(dbPath, encryptionKeyPath);
    
    // Initialize database with retry logic
    let dbInitialized = false;
    let dbInitRetries = 0;
    const maxRetries = 3;
    
    while (!dbInitialized && dbInitRetries < maxRetries) {
      try {
        await db.initialize();
        dbInitialized = true;
        logger.info('Database initialized successfully');
        initializationOrder.push('database');
      } catch (dbInitError: any) {
        dbInitRetries++;
        logger.error(`Database initialization failed (attempt ${dbInitRetries}/${maxRetries}): ${dbInitError.message}`);
        
        if (dbInitRetries >= maxRetries) {
          // Show error dialog on final attempt
          showErrorDialog(
            'Database Error',
            `Failed to initialize database after ${maxRetries} attempts: ${dbInitError.message}\n\nThe application will try to fix the database.`
          );
          
          // Try to fix the database as a last resort
          try {
            logger.info('Attempting to repair database...');
            
            // Try to reset the database
            const result = await db.resetDatabase(true);
            if (!result.success) {
              throw new Error(result.message);
            }
            
            // Try to initialize again after reset
            await db.initialize();
            dbInitialized = true;
            logger.info('Successfully reset and initialized the database');
          } catch (resetError: any) {
            logger.error(`Failed to repair database: ${resetError.message}`);
            showErrorDialog(
              'Critical Database Error',
              `Failed to repair database: ${resetError.message}\n\nThe application may not function correctly.`
            );
            throw new Error(`Database initialization failed: ${dbInitError.message}`);
          }
        } else {
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, 1000));
          logger.info(`Retrying database initialization (attempt ${dbInitRetries + 1}/${maxRetries})...`);
        }
      }
    }
    
    // Send progress update
    sendProgressUpdate('init-progress', 20, 'Database initialized');
    
    // Validate database schema with non-strict validation first
    if (!SchemaValidator) {
      logger.warn('Schema validator module could not be loaded, skipping schema validation');
    } else {
      const schemaValidator = new SchemaValidator(db);
      try {
        const validationResult = await schemaValidator.validate(false);
        
        if (!validationResult.valid) {
          logger.warn('Database schema has issues:', validationResult.issues);
          
          // Try to repair schema by ensuring all tables exist
          logger.info('Attempting to repair database schema...');
          // Use synchronous schema initialization to repair database
          if (typeof db.initializeSchemaSync === 'function') {
            db.initializeSchemaSync();
          } else if (typeof db.initializeSchema === 'function') {
            await db.initializeSchema();
          } else {
            throw new Error('Database schema initialization method not found');
          }
          
          // Re-validate schema
          const reValidationResult = await schemaValidator.validate(false);
          if (!reValidationResult.valid) {
            logger.warn('Database schema still has issues after repair attempt:', reValidationResult.issues);
          } else {
            logger.info('Database schema successfully repaired');
          }
        } else {
          logger.info('Database schema validation passed');
        }
      } catch (error: any) {
        logger.error('Database schema validation failed:', error);
        throw new Error(`Schema validation failed: ${error.message}`);
      }
    }

    // Initialize Settings service first as it's required by most other services
    sendProgressUpdate('init-progress', 30, 'Initializing settings service');
    try {
      if (!SettingsService) {
        throw new Error('Settings service module could not be loaded');
      }
      settingsService = new SettingsService(db);
      await settingsService.initialize();
      initializationOrder.push('settings');
    } catch (error: any) {
      logger.error('Failed to initialize settings service:', error);
      throw new Error(`Settings service initialization failed: ${error.message}`);
    }
    
    // Initialize User service before services that depend on it
    sendProgressUpdate('init-progress', 40, 'Initializing user service');
    try {
      if (!UserService) {
        throw new Error('User service module could not be loaded');
      }
      userService = new UserService(db, settingsService);
      await userService.initialize();
      initializationOrder.push('user');
    } catch (error: any) {
      logger.error('Failed to initialize user service:', error);
      throw new Error(`User service initialization failed: ${error.message}`);
    }

    // Initialize Organization service
    sendProgressUpdate('init-progress', 50, 'Initializing organization service');
    try {
      if (!OrganizationService) {
        throw new Error('Organization service module could not be loaded');
      }
      organizationService = new OrganizationService(db, settingsService);
      await organizationService.initialize();
      initializationOrder.push('organization');
    } catch (error: any) {
      logger.error('Failed to initialize organization service:', error);
      throw new Error(`Organization service initialization failed: ${error.message}`);
    }

    // Initialize contact service with its dependencies
    sendProgressUpdate('init-progress', 60, 'Initializing contact service');
    try {
      if (!ContactService) {
        throw new Error('Contact service module could not be loaded');
      }
      if (!userService || !organizationService) {
        throw new Error('Required dependencies not initialized');
      }
      contactService = new ContactService(db, userService, organizationService);
      await contactService.initialize();
      initializationOrder.push('contact');
      logger.info('Contact service initialized successfully');
    } catch (error: any) {
      logger.error('Failed to initialize contact service:', error);
      throw new Error(`Contact service initialization failed: ${error.message}`);
    }

    // Initialize AI service
    sendProgressUpdate('init-progress', 70, 'Initializing AI service');
    try {
      if (!AIService) {
        throw new Error('AI service module could not be loaded');
      }
      if (!settingsService) {
        throw new Error('Settings service required but not initialized');
      }
      aiService = new AIService(settingsService);
      await aiService.initialize();
      initializationOrder.push('ai');
    } catch (error: any) {
      logger.error('Failed to initialize AI service:', error);
      throw new Error(`AI service initialization failed: ${error.message}`);
    }
    
    // Load TransformersService dynamically and initialize it only if settings allow
    try {
      // Dynamically import TransformersService
      const useLocalModels = await settingsService.get('ai.useLocalModels') || false;
      
      if (useLocalModels) {
        sendProgressUpdate('init-progress', 75, 'Loading local AI models');
        
        try {
          const transformersModule = await import('../services/TransformersService');
          TransformersService = transformersModule.default;
          
          if (TransformersService) {
            const modelsCacheDir = join(app.getPath('userData'), 'models');
            const modelName = await settingsService.get('ai.localModelName') || 'Xenova/all-MiniLM-L6-v2';
            
            const transformersOptions: TransformersOptions = {
              cacheDir: modelsCacheDir,
              useLocalModels,
              modelName
            };
            
            transformersService = new TransformersService(transformersOptions);
            await transformersService.initialize();
            initializationOrder.push('transformers');
            logger.info('Transformers service initialized with local models');
          }
        } catch (error: any) {
          logger.warn('Failed to initialize Transformers service:', error.message);
          // This is non-critical, so we just log it and continue
        }
      } else {
        logger.info('Local AI models disabled, skipping Transformers service initialization');
      }
    } catch (error: any) {
      logger.warn('Error checking AI settings:', error.message);
      // Non-critical, continue
    }
    
    // Initialize Sync service
    sendProgressUpdate('init-progress', 80, 'Initializing sync service');
    try {
      if (!SyncService) {
        throw new Error('Sync service module could not be loaded');
      }
      if (!db || !settingsService) {
        throw new Error('Required dependencies not initialized');
      }
      syncService = new SyncService(db, settingsService);
      await syncService.initialize();
      initializationOrder.push('sync');
    } catch (error: any) {
      logger.error('Failed to initialize sync service:', error);
      throw new Error(`Sync service initialization failed: ${error.message}`);
    }
    
    // Initialize LinkedIn service
    sendProgressUpdate('init-progress', 85, 'Initializing LinkedIn service');
    try {
      if (!LinkedInService) {
        throw new Error('LinkedIn service module could not be loaded');
      }
      if (!settingsService) {
        throw new Error('Required dependencies not initialized');
      }
      linkedInService = new LinkedInService(settingsService);
      await linkedInService.initialize();
      initializationOrder.push('linkedin');
    } catch (error: any) {
      logger.error('Failed to initialize LinkedIn service:', error);
      throw new Error(`LinkedIn service initialization failed: ${error.message}`);
    }
    
    // Initialize Payment service
    sendProgressUpdate('init-progress', 90, 'Initializing payment service');
    try {
      if (!PaymentService) {
        throw new Error('Payment service module could not be loaded');
      }
      if (!settingsService) {
        throw new Error('Required dependencies not initialized');
      }
      paymentService = new PaymentService(settingsService);
      await paymentService.initialize();
      initializationOrder.push('payment');
    } catch (error: any) {
      logger.error('Failed to initialize payment service:', error);
      throw new Error(`Payment service initialization failed: ${error.message}`);
    }
    
    // Initialize Reporting service
    sendProgressUpdate('init-progress', 95, 'Initializing reporting service');
    try {
      if (!ReportingService) {
        throw new Error('Reporting service module could not be loaded');
      }
      if (!db || !contactService) {
        throw new Error('Required dependencies not initialized');
      }
      reportingService = new ReportingService(db, contactService);
      await reportingService.initialize();
      initializationOrder.push('reporting');
    } catch (error: any) {
      logger.error('Failed to initialize reporting service:', error);
      throw new Error(`Reporting service initialization failed: ${error.message}`);
    }
    
    // Initialize Agent Manager
    sendProgressUpdate('init-progress', 97, 'Initializing agent manager');
    try {
      if (!AgentManager) {
        throw new Error('Agent manager module could not be loaded');
      }
      if (!settingsService || !aiService) {
        throw new Error('Required dependencies not initialized');
      }
      agentManager = new AgentManager(settingsService, aiService);
      await agentManager.initialize();
      initializationOrder.push('agent');
    } catch (error: any) {
      logger.error('Failed to initialize agent manager:', error);
      throw new Error(`Agent manager initialization failed: ${error.message}`);
    }
    
    // Complete initialization
    sendProgressUpdate('init-progress', 100, 'All services initialized');
    logger.info(`Services initialized in order: ${initializationOrder.join(', ')}`);
    
    return true;
  } catch (error: any) {
    logger.error('Critical service initialization error:', error);
    return false;
  }
}

/**
 * Shutdown a specific service
 * @param {string} serviceName - Name of the service to shut down
 * @returns {Promise<ServiceInitResult>} Result of the shutdown operation
 */
async function shutdownService(serviceName: string): Promise<ServiceInitResult> {
  try {
    switch(serviceName) {
      case 'agent':
        if (agentManager) {
          await agentManager.shutdown();
          agentManager = null;
          logger.info('Agent manager shut down');
        }
        break;
        
      case 'reporting':
        if (reportingService) {
          await reportingService.shutdown();
          reportingService = null;
          logger.info('Reporting service shut down');
        }
        break;
        
      case 'payment':
        if (paymentService) {
          await paymentService.shutdown();
          paymentService = null;
          logger.info('Payment service shut down');
        }
        break;
        
      case 'linkedin':
        if (linkedInService) {
          await linkedInService.shutdown();
          linkedInService = null;
          logger.info('LinkedIn service shut down');
        }
        break;
        
      case 'sync':
        if (syncService) {
          await syncService.shutdown();
          syncService = null;
          logger.info('Sync service shut down');
        }
        break;
        
      case 'transformers':
        if (transformersService) {
          await transformersService.shutdown();
          transformersService = null;
          logger.info('Transformers service shut down');
        }
        break;
        
      case 'ai':
        if (aiService) {
          await aiService.shutdown();
          aiService = null;
          logger.info('AI service shut down');
        }
        break;
        
      case 'contact':
        if (contactService) {
          await contactService.shutdown();
          contactService = null;
          logger.info('Contact service shut down');
        }
        break;
        
      case 'organization':
        if (organizationService) {
          await organizationService.shutdown();
          organizationService = null;
          logger.info('Organization service shut down');
        }
        break;
        
      case 'user':
        if (userService) {
          await userService.shutdown();
          userService = null;
          logger.info('User service shut down');
        }
        break;
        
      case 'settings':
        if (settingsService) {
          await settingsService.shutdown();
          settingsService = null;
          logger.info('Settings service shut down');
        }
        break;
        
      case 'database':
        if (db) {
          await db.shutdown();
          db = null;
          logger.info('Database shut down');
        }
        break;
        
      default:
        logger.warn(`Unknown service: ${serviceName}`);
        return { success: false, message: `Unknown service: ${serviceName}` };
    }
    
    return { success: true, message: `${serviceName} service shut down successfully`, service: serviceName };
  } catch (error: any) {
    logger.error(`Error shutting down ${serviceName} service:`, error);
    return { success: false, message: `Error shutting down ${serviceName} service: ${error.message}`, service: serviceName };
  }
}

/**
 * Shutdown all services in reverse initialization order
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down all services...');
  
  const serviceShutdownOrder = [
    'agent',
    'reporting',
    'payment',
    'linkedin',
    'sync',
    'transformers',
    'ai',
    'contact',
    'organization',
    'user',
    'settings',
    'database'
  ];
  
  // Fix the Array type issue
  const results: ServiceInitResult[] = [];
  let allSuccessful = true;
  
  for (const serviceName of serviceShutdownOrder) {
    try {
      const result = await shutdownService(serviceName);
      results.push(result);
      
      if (!result.success) {
        allSuccessful = false;
      }
    } catch (error: any) {
      logger.error(`Unexpected error shutting down ${serviceName}:`, error);
      results.push({ 
        success: false, 
        message: `Unexpected error shutting down ${serviceName}: ${error.message}`,
        service: serviceName
      });
      allSuccessful = false;
    }
  }
  
  // Log the summary of results
  results.forEach(result => {
    if (result.success) {
      logger.info(`✅ ${result.service}: ${result.message}`);
    } else {
      logger.error(`❌ ${result.service}: ${result.message}`);
    }
  });
  
  logger.info('Service shutdown complete');
  return allSuccessful;
}

/**
 * Get all initialized services
 * @returns {Services} Object containing all service instances
 */
export function getServices(): Services {
  logger.info('Getting services...');
  
  // Log service availability
  logger.info(`Services availability check:
    - Database: ${db ? 'Available' : 'Not available'}
    - Settings: ${settingsService ? 'Available' : 'Not available'}
    - Contact: ${contactService ? 'Available' : 'Not available'}
    - User: ${userService ? 'Available' : 'Not available'}
  `);
  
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