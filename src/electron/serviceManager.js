import { app } from 'electron';
import { join } from 'path';
import { logger } from '../utils/logger.js';
import { sendProgressUpdate } from './appSetup.js';
import { showErrorDialog } from './windowManager.js';

// Import services
import DatabaseService from '../services/DatabaseService.js';
import SettingsService from '../services/SettingsService.js';
import ContactService from '../services/ContactService.js';
import AIService from '../services/AIService.js';
import SyncService from '../services/SyncService.js';
import LinkedInService from '../services/LinkedInService.js';
import PaymentService from '../services/PaymentService.js';
import ReportingService from '../services/ReportingService.js';
import UserService from '../services/UserService.js';
import OrganizationService from '../services/OrganizationService.js';
import AgentManager from '../services/agents/AgentManager.js';
import SchemaValidator from '../utils/schemaValidator.js';

// Global references to service instances
let db = null;
let settingsService = null;
let contactService = null;
let aiService = null;
let syncService = null;
let linkedInService = null;
let paymentService = null;
let reportingService = null;
let userService = null;
let organizationService = null;
let transformersService = null;
let agentManager = null;

/**
 * Initialize all services required by the application
 * @returns {Promise<boolean>} True if all services initialized successfully
 */
export async function initializeServices() {
  const initializationOrder = [];
  // Declare TransformersService class variable here, initially null
  let TransformersService = null; 
  
  try {
    // Define database paths
    const userDataPath = app.getPath('userData');
    const dbPath = join(userDataPath, 'database.sqlite');
    const encryptionKeyPath = join(userDataPath, '.key');

    // Initialize database service using singleton pattern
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
      } catch (dbInitError) {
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
          } catch (resetError) {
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
    const schemaValidator = new SchemaValidator(db);
    try {
      const validationResult = await schemaValidator.validate(false);
      
      if (!validationResult.valid) {
        logger.warn('Database schema has issues:', validationResult.issues);
        
        // Try to repair schema by ensuring all tables exist
        logger.info('Attempting to repair database schema...');
        await db.initializeSchema();
        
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
    } catch (error) {
      logger.error('Database schema validation failed:', error);
      throw new Error(`Schema validation failed: ${error.message}`);
    }

    // Initialize Settings service first as it's required by most other services
    sendProgressUpdate('init-progress', 30, 'Initializing settings service');
    try {
      settingsService = new SettingsService(db);
      await settingsService.initialize();
      initializationOrder.push('settings');
    } catch (error) {
      logger.error('Failed to initialize settings service:', error);
      throw new Error(`Settings service initialization failed: ${error.message}`);
    }
    
    // Initialize User service before services that depend on it
    sendProgressUpdate('init-progress', 40, 'Initializing user service');
    try {
      userService = new UserService(db, settingsService);
      await userService.initialize();
      initializationOrder.push('user');
    } catch (error) {
      logger.error('Failed to initialize user service:', error);
      throw new Error(`User service initialization failed: ${error.message}`);
    }

    // Initialize Organization service
    sendProgressUpdate('init-progress', 50, 'Initializing organization service');
    try {
      organizationService = new OrganizationService(db, settingsService);
      await organizationService.initialize();
      initializationOrder.push('organization');
    } catch (error) {
      logger.error('Failed to initialize organization service:', error);
      throw new Error(`Organization service initialization failed: ${error.message}`);
    }

    // Initialize contact service with its dependencies
    sendProgressUpdate('init-progress', 60, 'Initializing contact service');
    try {
      if (!userService || !organizationService) {
        throw new Error('Required dependencies not initialized');
      }
      contactService = new ContactService(db, userService, organizationService);
      await contactService.initialize();
      initializationOrder.push('contact');
      logger.info('Contact service initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize contact service:', error);
      throw new Error(`Contact service initialization failed: ${error.message}`);
    }

    // Initialize AI service
    sendProgressUpdate('init-progress', 70, 'Initializing AI service');
    try {
      if (!settingsService) {
        throw new Error('Settings service required but not initialized');
      }
      aiService = new AIService(settingsService);
      await aiService.initialize();
      initializationOrder.push('ai');
    } catch (error) {
      logger.error('Failed to initialize AI service:', error);
      throw new Error(`AI service initialization failed: ${error.message}`);
    }
    
    // Load TransformersService dynamically and initialize it only if settings allow
    try {
      // Dynamically import TransformersService here
      try {
        const { default: TransformersServiceImport } = await import('../services/TransformersService.js');
        TransformersService = TransformersServiceImport;
        logger.info('TransformersService loaded dynamically.');
      } catch (importError) {
        logger.warn('TransformersService module not available, skipping import:', importError.message);
        TransformersService = null; // Ensure it's null if import fails
      }

      const settings = await settingsService.getSettings();
      
      if (settings.localAiEnabled !== false && TransformersService) {
        sendProgressUpdate('init-progress', 80, 'Initializing local AI models');
        transformersService = new TransformersService(settingsService);
        await transformersService.initialize();
        initializationOrder.push('transformers');
      }
    } catch (error) {
      logger.warn('Error initializing TransformersService:', error);
      logger.info('Continuing without local AI capabilities');
    }
    
    // Initialize remaining services with dependency checks
    try {
      if (!db || !settingsService) {
        throw new Error('Core services not initialized');
      }
      
      // Initialize sync service
      sendProgressUpdate('init-progress', 85, 'Initializing sync service');
      syncService = new SyncService(db, settingsService);
      await syncService.initialize();
      initializationOrder.push('sync');
      
      // Initialize LinkedIn service
      sendProgressUpdate('init-progress', 90, 'Initializing LinkedIn service');
      if (!contactService) {
        throw new Error('Contact service required but not initialized');
      }
      linkedInService = new LinkedInService(settingsService, contactService);
      await linkedInService.initialize();
      initializationOrder.push('linkedin');
      
      // Initialize Payment service
      sendProgressUpdate('init-progress', 95, 'Initializing payment service');
      try {
        paymentService = new PaymentService(settingsService);
        await paymentService.initialize();
        initializationOrder.push('payment');
      } catch (paymentError) {
        logger.warn(`PaymentService initialization failed: ${paymentError.message}. Payment features may be unavailable.`);
        // Do not re-throw, allow other services to initialize
      }
      
      // Initialize Reporting service
      reportingService = new ReportingService(db, settingsService);
      await reportingService.initialize();
      initializationOrder.push('reporting');
      
      // Prepare the services object for AgentManager
      const servicesForAgentManager = {
        db,
        settingsService,
        contactService,
        aiService,
        syncService,
        linkedInService,
        paymentService, // May be null if initialization failed, AgentManager should handle this
        reportingService,
        userService,
        organizationService,
        transformersService // May be null if not enabled/initialized
      };
      
      // Initialize Agent Manager last as it may depend on other services
      agentManager = new AgentManager(servicesForAgentManager); // Pass the services object
      await agentManager.initialize();
      initializationOrder.push('agent');
      
    } catch (error) {
      logger.error('Failed to initialize remaining services:', error);
      throw new Error(`Service initialization failed: ${error.message}`);
    }

    // Log successful initialization
    logger.info('All services initialized successfully in order:', initializationOrder.join(' -> '));
    return true;
    
  } catch (error) {
    logger.error('Service initialization failed. Cleaning up...', error);
    logger.info('Services initialized before failure:', initializationOrder.join(' -> '));
    
    // Attempt to clean up initialized services in reverse order
    for (const service of initializationOrder.reverse()) {
      try {
        await shutdownService(service);
      } catch (cleanupError) {
        logger.error(`Failed to clean up ${service} service:`, cleanupError);
      }
    }
    
    throw error;
  }
}

/**
 * Shutdown a specific service
 * @param {string} serviceName - Name of the service to shutdown
 */
async function shutdownService(serviceName) {
  try {
    switch (serviceName) {
      case 'database':
        await db?.close();
        break;
      case 'settings':
        await settingsService?.shutdown();
        break;
      case 'user':
        await userService?.shutdown();
        break;
      case 'organization':
        await organizationService?.shutdown();
        break;
      case 'contact':
        await contactService?.shutdown();
        break;
      case 'ai':
        await aiService?.shutdown();
        break;
      case 'transformers':
        await transformersService?.shutdown();
        break;
      case 'sync':
        await syncService?.shutdown();
        break;
      case 'linkedin':
        await linkedInService?.shutdown();
        break;
      case 'payment':
        await paymentService?.shutdown();
        break;
      case 'reporting':
        await reportingService?.shutdown();
        break;
      case 'agent':
        await agentManager?.shutdown();
        break;
    }
    logger.info(`${serviceName} service shut down successfully`);
  } catch (error) {
    logger.error(`Error shutting down ${serviceName} service:`, error);
    throw error;
  }
}

/**
 * Shutdown all services gracefully
 * @returns {Promise<void>}
 */
export async function shutdownServices() {
  logger.info('Shutting down services...');
  
  try {
    // Shutdown in reverse order of initialization
    
    // Shutdown AgentManager first
    if (agentManager) {
      logger.info('Shutting down AgentManager...');
      await agentManager.shutdown();
      agentManager = null;
    }
    
    // Shutdown Organization service
    if (organizationService) {
      logger.info('Shutting down Organization service...');
      await organizationService.shutdown();
      organizationService = null;
    }
    
    // Shutdown User service
    if (userService) {
      logger.info('Shutting down User service...');
      await userService.shutdown();
      userService = null;
    }
    
    // Shutdown Reporting service
    if (reportingService) {
      logger.info('Shutting down Reporting service...');
      await reportingService.shutdown();
      reportingService = null;
    }
    
    // Shutdown Payment service
    if (paymentService) {
      logger.info('Shutting down Payment service...');
      await paymentService.shutdown();
      paymentService = null;
    }
    
    // Shutdown LinkedIn service
    if (linkedInService) {
      logger.info('Shutting down LinkedIn service...');
      await linkedInService.shutdown();
      linkedInService = null;
    }
    
    // Shutdown Sync service
    if (syncService) {
      logger.info('Shutting down Sync service...');
      await syncService.shutdown();
      syncService = null;
    }
    
    // Shutdown Transformers service
    if (transformersService) {
      logger.info('Shutting down Transformers service...');
      await transformersService.shutdown();
      transformersService = null;
    }
    
    // Shutdown AI service
    if (aiService) {
      logger.info('Shutting down AI service...');
      await aiService.shutdown();
      aiService = null;
    }
    
    // Shutdown Contact service
    if (contactService) {
      logger.info('Shutting down Contact service...');
      await contactService.shutdown();
      contactService = null;
    }
    
    // Shutdown Settings service
    if (settingsService) {
      logger.info('Shutting down Settings service...');
      await settingsService.shutdown();
      settingsService = null;
    }
    
    // Shutdown Database service last
    if (db) {
      logger.info('Shutting down Database service...');
      await db.shutdown();
      db = null;
    }
    
    logger.info('All services shut down successfully');
  } catch (error) {
    logger.error('Error shutting down services:', error);
  }
}

/**
 * Get all initialized services
 * @returns {Object} Object containing all service instances
 */
export function getServices() {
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