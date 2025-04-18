const { app } = require('electron');
const path = require('path');
const logger = require('../utils/logger');
const { sendProgressUpdate } = require('./appSetup');
const { showErrorDialog } = require('./windowManager');

// Import services
const DatabaseService = require('../services/DatabaseService');
const SettingsService = require('../services/SettingsService');
const ContactService = require('../services/ContactService');
const AIService = require('../services/AIService');
const SyncService = require('../services/SyncService');
const LinkedInService = require('../services/LinkedInService');
const PaymentService = require('../services/PaymentService');
const ReportingService = require('../services/ReportingService');
const UserService = require('../services/UserService');
const OrganizationService = require('../services/OrganizationService');
// Import TransformersService if available
let TransformersService = null;
try {
  TransformersService = require('../services/TransformersService');
} catch (error) {
  logger.warn('TransformersService not available, skipping import:', error.message);
}
// Import AgentManager
const AgentManager = require('../services/agents/AgentManager');
// Import SchemaValidator
const SchemaValidator = require('../utils/schemaValidator');

// Configuration paths
const userDataPath = app.getPath('userData');
const dbPath = path.join(userDataPath, 'database.db');
const encryptionKeyPath = path.join(userDataPath, 'encryption.key');
const modelsCachePath = path.join(userDataPath, 'models');
const exportsPath = path.join(userDataPath, 'exports');
const backupsPath = path.join(userDataPath, 'backups');
const logsPath = path.join(userDataPath, 'logs');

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
async function initializeServices() {
  try {
    // Initialize database service using singleton pattern
    db = DatabaseService.getInstance(dbPath, encryptionKeyPath);
    
    // Initialize database with retry logic
    let dbInitialized = false;
    let dbInitRetries = 0;
    const maxRetries = 3;
    
    while (!dbInitialized && dbInitRetries < maxRetries) {
      try {
        await db.initialize();
        dbInitialized = true;
        logger.info('Database initialized successfully');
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
    }
    
    // Initialize settings service with database reference
    sendProgressUpdate('init-progress', 30, 'Initializing settings service');
    settingsService = new SettingsService(db);
    logger.info('Initializing settings service...');
    await settingsService.initialize();
    
    // Initialize contact service
    sendProgressUpdate('init-progress', 40, 'Initializing contact service');
    contactService = new ContactService(db);
    logger.info('Initializing contact service...');
    await contactService.initialize();
    
    // Initialize AI service
    sendProgressUpdate('init-progress', 50, 'Initializing AI service');
    aiService = new AIService(settingsService);
    await aiService.initialize();
    
    // Load TransformersService dynamically and initialize it only if settings allow
    try {
      const settings = await settingsService.getSettings();
      
      if (settings.localAiEnabled !== false && TransformersService) { // Default to true if not set
        sendProgressUpdate('init-progress', 60, 'Initializing local AI models');
        transformersService = new TransformersService(settingsService);
        await transformersService.initialize();
      } else {
        logger.info('Local AI is disabled in settings or not available, skipping TransformersService initialization');
      }
    } catch (error) {
      logger.error('Error initializing TransformersService:', error);
      logger.info('Continuing without local AI capabilities');
    }
    
    // Initialize sync service
    sendProgressUpdate('init-progress', 65, 'Initializing sync service');
    syncService = new SyncService(db, settingsService);
    await syncService.initialize();
    
    // Initialize LinkedIn service
    sendProgressUpdate('init-progress', 70, 'Initializing LinkedIn service');
    linkedInService = new LinkedInService(settingsService, contactService);
    await linkedInService.initialize();
    
    // Initialize Payment service
    sendProgressUpdate('init-progress', 75, 'Initializing payment service');
    paymentService = new PaymentService(settingsService);
    await paymentService.initialize();
    
    // Initialize Reporting service
    sendProgressUpdate('init-progress', 80, 'Initializing reporting service');
    reportingService = new ReportingService(db, contactService);
    await reportingService.initialize();
    
    // Initialize User service
    sendProgressUpdate('init-progress', 85, 'Initializing user service');
    userService = new UserService(db, settingsService);
    await userService.initialize();
    
    // Initialize Organization service
    sendProgressUpdate('init-progress', 90, 'Initializing organization service');
    organizationService = new OrganizationService(db);
    await organizationService.initialize();
    
    // Initialize AgentManager with all required services
    sendProgressUpdate('init-progress', 95, 'Initializing AI agents');
    agentManager = new AgentManager({
      transformersService,
      contactService,
      organizationService,
      scrapeService: linkedInService // Use LinkedIn service for scraping
    });
    
    // Set up progress callbacks for agents
    if (agentManager.agents && agentManager.agents.contactImport) {
      agentManager.agents.contactImport.setProgressCallback((percent, message) => {
        sendProgressUpdate('import-progress', percent, message);
      });
    }
    
    if (agentManager.agents && agentManager.agents.linkedInEnrichment) {
      agentManager.agents.linkedInEnrichment.setProgressCallback((percent, message) => {
        sendProgressUpdate('enrich-progress', percent, message);
      });
    }
    
    if (agentManager.agents && agentManager.agents.organization) {
      agentManager.agents.organization.setProgressCallback((percent, message) => {
        sendProgressUpdate('org-progress', percent, message);
      });
    }
    
    logger.info('AgentManager created (will initialize on demand)');
    sendProgressUpdate('init-progress', 100, 'All services initialized');
    
    logger.info('All services initialized successfully');
    
    // Return success
    return true;
  } catch (error) {
    logger.error('Error initializing services:', error);
    
    // Show error dialog
    showErrorDialog(
      'Initialization Error', 
      `Failed to initialize services: ${error.message}\n\nPlease restart the application. If the problem persists, please contact support.`
    );
    
    // Return failure
    return false;
  }
}

/**
 * Gracefully shut down all services
 * @returns {Promise<void>}
 */
async function shutdownServices() {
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
 * Get references to all initialized services
 * @returns {Object} Object containing references to all service instances
 */
function getServices() {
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

module.exports = {
  initializeServices,
  shutdownServices,
  getServices
}; 