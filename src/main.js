const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const isDev = process.env.NODE_ENV !== 'production';
const logger = require('./utils/logger');

// Import services
const DatabaseService = require('./services/DatabaseService');
const SettingsService = require('./services/SettingsService');
const ContactService = require('./services/ContactService');
const AIService = require('./services/AIService');
const SyncService = require('./services/SyncService');
const LinkedInService = require('./services/LinkedInService');
const PaymentService = require('./services/PaymentService');
const ReportingService = require('./services/ReportingService');
const UserService = require('./services/UserService');
const OrganizationService = require('./services/OrganizationService');
// We'll load TransformersService dynamically later
let TransformersService = null;
// Import AgentManager for managing AI agents
const AgentManager = require('./services/agents/AgentManager');

// Keep a global reference of the window object to prevent garbage collection
let mainWindow;

// Global references to service instances
let db, settingsService, contactService, aiService, syncService, linkedInService, paymentService, reportingService, userService, transformersService;
// Add organizationService reference
let organizationService;
// Add agentManager reference
let agentManager;

// Configuration for development vs production
const userDataPath = app.getPath('userData');
const dbPath = path.join(userDataPath, 'personalflow.db');
const encryptionKeyPath = path.join(userDataPath, 'encryption.key');

// In development mode, use electron-reload to watch for changes
if (isDev) {
  try {
    require('electron-reload')(__dirname, {
      electron: path.join(__dirname, '..', 'node_modules', '.bin', 'electron'),
      hardResetMethod: 'exit'
    });
  } catch (err) {
    console.error('Failed to load electron-reload:', err);
  }
}

// Ensure app directories exist
function ensureDirectories() {
  if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true });
  }
}

// Create the main application window
function createWindow() {
  ensureDirectories();
  
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    show: false,
    backgroundColor: '#ffffff'
  });

  // Load the app - use Vite dev server in development mode, 
  // or load the built HTML file in production
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Dereference the window object when closed
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Add IPC event emission for agent progress updates
function sendProgressUpdate(channel, percent, message) {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send(channel, percent, message);
  }
}

// Initialize all services
async function initializeServices() {
  try {
    // Initialize database service using singleton pattern
    db = DatabaseService.getInstance(dbPath, encryptionKeyPath);
    await db.initialize();
    
    // Reset user_profiles table to ensure it has the correct schema
    await db.resetUserProfilesTable();
    
    // Initialize settings service with database reference
    settingsService = new SettingsService(db);
    await settingsService.initialize();
    
    // Initialize contact service
    contactService = new ContactService(db);
    await contactService.initialize();
    
    // Initialize AI service
    aiService = new AIService(settingsService);
    await aiService.initialize();
    
    // Load TransformersService dynamically and initialize it only if settings allow
    try {
      const settings = await settingsService.getSettings();
      
      if (settings.localAiEnabled !== false) { // Default to true if not set
        TransformersService = require('./services/TransformersService');
        transformersService = new TransformersService(settingsService);
        await transformersService.initialize();
      } else {
        logger.info('Local AI is disabled in settings, skipping TransformersService initialization');
      }
    } catch (error) {
      logger.error('Error initializing TransformersService:', { error });
      logger.info('Continuing without local AI capabilities');
    }
    
    // Initialize sync service
    syncService = new SyncService(db, settingsService);
    await syncService.initialize();
    
    // Initialize LinkedIn service
    linkedInService = new LinkedInService(settingsService, contactService);
    await linkedInService.initialize();
    
    // Initialize Payment service
    paymentService = new PaymentService(settingsService);
    await paymentService.initialize();
    
    // Initialize Reporting service
    reportingService = new ReportingService(db, contactService);
    await reportingService.initialize();
    
    // Initialize User service
    userService = new UserService(db, settingsService);
    await userService.initialize();
    
    // Initialize Organization service
    organizationService = new OrganizationService(db);
    await organizationService.initialize();
    
    // Initialize AgentManager with all required services
    agentManager = new AgentManager({
      transformersService,
      contactService,
      organizationService,
      scrapeService: linkedInService // Use LinkedIn service for scraping
    });
    
    // Set up progress callbacks for agents
    if (agentManager.agents.contactImport) {
      agentManager.agents.contactImport.setProgressCallback((percent, message) => {
        sendProgressUpdate('import-progress', percent, message);
      });
    }
    
    if (agentManager.agents.linkedInEnrichment) {
      agentManager.agents.linkedInEnrichment.setProgressCallback((percent, message) => {
        sendProgressUpdate('enrich-progress', percent, message);
      });
    }
    
    if (agentManager.agents.organization) {
      agentManager.agents.organization.setProgressCallback((percent, message) => {
        sendProgressUpdate('org-progress', percent, message);
      });
    }
    
    logger.info('AgentManager created (will initialize on demand)');
    
    logger.info('All services initialized successfully');
    
    // Return success
    return true;
  } catch (error) {
    logger.error('Error initializing services:', { error });
    
    // Show error dialog only if window is created
    if (mainWindow) {
      dialog.showErrorBox('Initialization Error', `Failed to initialize services: ${error.message}\n\nPlease restart the application. If the problem persists, please contact support.`);
    }
    
    // Return failure
    return false;
  }
}

// Initialize the app when Electron is ready
app.whenReady().then(async () => {
  // Create the main window
  createWindow();

  try {
    // Initialize services and check for success
    const servicesInitialized = await initializeServices();
    
    if (!servicesInitialized) {
      logger.error('Failed to initialize services, some functionality may be limited');
      // Optionally show a notification in the renderer
      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('services-init-failed');
      }
    }
    
    // Set up IPC handlers for communication with renderer process
    setupIpcHandlers();
    
    // Show the window when everything is ready
    if (mainWindow) {
      mainWindow.show();
      // If in dev mode, open DevTools
      if (isDev) {
        mainWindow.webContents.openDevTools();
      }
    }
  } catch (error) {
    logger.error('Critical error during app initialization:', { error });
    if (mainWindow) {
      dialog.showErrorBox(
        'Critical Error', 
        `A critical error occurred during application startup: ${error.message}\n\nThe application may not function correctly.`
      );
    }
  }

  // On macOS, recreate the window when the dock icon is clicked
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Set up IPC handlers for communication between main and renderer processes
function setupIpcHandlers() {
  // Register AgentManager IPC handlers if available
  if (agentManager) {
    agentManager.registerIpcHandlers(ipcMain);
  }
  
  // Contact management handlers
  ipcMain.handle('save-contact', async (event, contactData) => {
    try {
      const result = await contactService.saveContact(contactData);
      return { success: true, data: result };
    } catch (error) {
      console.error('Error saving contact:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contacts', async (event) => {
    try {
      if (!contactService) {
        console.error('Contact service is not initialized');
        return { success: false, message: 'Contact service is not available' };
      }
      const contacts = await contactService.getContacts();
      return { success: true, data: contacts };
    } catch (error) {
      console.error('Error getting contacts:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contact-by-id', async (event, id) => {
    try {
      const contact = await contactService.getContactById(id);
      return { success: true, data: contact };
    } catch (error) {
      console.error(`Error getting contact #${id}:`, error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-recent-contacts', async (event, limit = 5) => {
    try {
      if (!contactService) {
        console.error('Contact service is not initialized');
        return { success: false, message: 'Contact service is not available' };
      }
      // Get all contacts and sort by updated_at
      const contacts = await contactService.getContacts();
      const sortedContacts = contacts
        .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
        .slice(0, limit);
      
      return { success: true, data: sortedContacts };
    } catch (error) {
      console.error('Error getting recent contacts:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('delete-contact', async (event, id) => {
    try {
      await contactService.deleteContact(id);
      return { success: true };
    } catch (error) {
      console.error(`Error deleting contact #${id}:`, error);
      return { success: false, message: error.message };
    }
  });

  // Notes handlers
  ipcMain.handle('save-note', async (event, note) => {
    try {
      const result = await contactService.saveNote(note);
      return { success: true, data: result };
    } catch (error) {
      console.error('Error saving note:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-notes-by-contact-id', async (event, contactId) => {
    try {
      const notes = await contactService.getNotesByContactId(contactId);
      return { success: true, data: notes };
    } catch (error) {
      console.error(`Error getting notes for contact #${contactId}:`, error);
      return { success: false, message: error.message };
    }
  });

  // Reminder handlers
  ipcMain.handle('save-reminder', async (event, reminder) => {
    try {
      const result = await contactService.saveReminder(reminder);
      return { success: true, data: result };
    } catch (error) {
      console.error('Error saving reminder:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-upcoming-reminders', async (event) => {
    try {
      if (!contactService) {
        console.error('Contact service is not initialized');
        return { success: false, message: 'Contact service is not available' };
      }
      const reminders = await contactService.getUpcomingReminders();
      return { success: true, data: reminders };
    } catch (error) {
      console.error('Error getting upcoming reminders:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-reminder-by-id', async (event, id) => {
    try {
      const reminder = await contactService.getReminder(id);
      return { success: true, data: reminder };
    } catch (error) {
      console.error(`Error getting reminder #${id}:`, error);
      return { success: false, message: error.message };
    }
  });

  // AI assistance handlers
  ipcMain.handle('generate-outreach-template', async (event, contactId, purpose) => {
    try {
      const template = await aiService.generateOutreachTemplate(contactId, purpose);
      return { success: true, data: template };
    } catch (error) {
      console.error('Error generating outreach template:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('summarize-notes', async (event, contactId) => {
    try {
      const summary = await aiService.summarizeNotes(contactId);
      return { success: true, data: summary };
    } catch (error) {
      console.error('Error summarizing notes:', error);
      return { success: false, message: error.message };
    }
  });

  // Sync handlers
  ipcMain.handle('start-sync', async (event) => {
    try {
      await syncService.startSync();
      return { success: true };
    } catch (error) {
      console.error('Error starting sync:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-sync-status', async (event) => {
    try {
      const status = await syncService.getSyncStatus();
      return { success: true, data: status };
    } catch (error) {
      console.error('Error getting sync status:', error);
      return { success: false, message: error.message };
    }
  });

  // Settings handlers
  ipcMain.handle('save-settings', async (event, settings) => {
    try {
      await settingsService.saveSettings(settings);
      return { success: true };
    } catch (error) {
      console.error('Error saving settings:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-settings', async (event) => {
    try {
      const settings = await settingsService.getSettings();
      return { success: true, data: settings };
    } catch (error) {
      console.error('Error getting settings:', error);
      return { success: false, message: error.message };
    }
  });

  // Database reset handler
  ipcMain.handle('reset-database', async (event, { backup = true, confirmationCode } = {}) => {
    try {
      // This is a destructive operation, require confirmation code
      if (confirmationCode !== 'RESET_DB_CONFIRM') {
        return { success: false, message: 'Invalid confirmation code' };
      }
      
      console.warn('Database reset requested by user');
      
      // Check if database service is available
      if (!db) {
        return { success: false, message: 'Database service is not available' };
      }
      
      const result = await db.resetDatabase(backup);
      
      // Create the basic tables again and reinitialize services
      const servicesInitialized = await initializeServices();
      
      if (!servicesInitialized) {
        return { success: false, message: 'Database reset was successful but services failed to initialize' };
      }
      
      return { success: true, message: 'Database reset successful' };
    } catch (error) {
      console.error('Error resetting database:', error);
      return { success: false, message: error.message };
    }
  });

  // LinkedIn enrichment handler
  ipcMain.handle('enrich-contact-from-linkedin', async (event, contactId, linkedInUrl) => {
    try {
      const enrichedContact = await linkedInService.enrichContact(contactId, linkedInUrl);
      return { success: true, data: enrichedContact };
    } catch (error) {
      console.error('Error enriching contact from LinkedIn:', error);
      return { success: false, message: error.message };
    }
  });

  // Subscription and payment handlers
  ipcMain.handle('get-subscription-status', async (event) => {
    try {
      const status = await paymentService.getSubscriptionStatus();
      return { success: true, data: status };
    } catch (error) {
      console.error('Error getting subscription status:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('open-subscription-portal', async (event) => {
    try {
      const url = await paymentService.openCustomerPortal();
      return { success: true, data: { url } };
    } catch (error) {
      console.error('Error opening subscription portal:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('create-checkout-session', async (event) => {
    try {
      const url = await paymentService.createCheckoutSession();
      return { success: true, data: { url } };
    } catch (error) {
      console.error('Error creating checkout session:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-subscription-plans', async (event) => {
    try {
      const plans = await paymentService.getPlans();
      return { success: true, data: plans };
    } catch (error) {
      console.error('Error getting subscription plans:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('check-feature-availability', async (event, featureName) => {
    try {
      const isAvailable = await paymentService.isFeatureAvailable(featureName);
      return { success: true, data: { available: isAvailable } };
    } catch (error) {
      console.error(`Error checking feature availability for ${featureName}:`, error);
      return { success: false, message: error.message };
    }
  });

  // Reporting handlers
  ipcMain.handle('generate-dashboard', async (event) => {
    try {
      const dashboard = await reportingService.generateDashboard();
      return { success: true, data: dashboard };
    } catch (error) {
      console.error('Error generating dashboard:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contact-growth', async (event, options) => {
    try {
      const metrics = await reportingService.getContactGrowthMetrics(options);
      return { success: true, data: metrics };
    } catch (error) {
      console.error('Error getting contact growth metrics:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-activity-metrics', async (event, options) => {
    try {
      const metrics = await reportingService.getActivityMetrics(options);
      return { success: true, data: metrics };
    } catch (error) {
      console.error('Error getting activity metrics:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-contact-segmentation', async (event) => {
    try {
      const segmentation = await reportingService.getContactSegmentation();
      return { success: true, data: segmentation };
    } catch (error) {
      console.error('Error getting contact segmentation:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-followup-effectiveness', async (event) => {
    try {
      const effectiveness = await reportingService.getFollowUpEffectiveness();
      return { success: true, data: effectiveness };
    } catch (error) {
      console.error('Error getting follow-up effectiveness:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('export-contacts', async (event, options) => {
    try {
      const exportPath = await reportingService.exportContacts(options);
      
      // Show notification that export is complete
      if (mainWindow) {
        mainWindow.webContents.send('export-complete', { path: exportPath });
      }
      
      return { success: true, data: { path: exportPath } };
    } catch (error) {
      console.error('Error exporting contacts:', error);
      return { success: false, message: error.message };
    }
  });

  // User profile handlers
  ipcMain.handle('get-current-user', async (event) => {
    try {
      const user = await userService.getCurrentUser();
      return { success: true, data: user };
    } catch (error) {
      console.error('Error getting current user:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('update-user-profile', async (event, profileData) => {
    try {
      const updatedProfile = await userService.updateUserProfile(profileData);
      return { success: true, data: updatedProfile };
    } catch (error) {
      console.error('Error updating user profile:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('get-onboarding-status', async (event) => {
    try {
      const status = await userService.getOnboardingStatus();
      return { success: true, data: status };
    } catch (error) {
      console.error('Error getting onboarding status:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('update-onboarding-status', async (event, step, completed) => {
    try {
      const updatedProfile = await userService.updateOnboardingStatus(step, completed);
      return { success: true, data: updatedProfile };
    } catch (error) {
      console.error('Error updating onboarding status:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('set-profile-picture', async (event, filePath) => {
    try {
      const updatedProfile = await userService.setProfilePicture(filePath);
      return { success: true, data: updatedProfile };
    } catch (error) {
      console.error('Error setting profile picture:', error);
      return { success: false, message: error.message };
    }
  });

  // Local AI model handlers
  ipcMain.handle('get-available-local-models', async (event) => {
    try {
      if (!transformersService) {
        return { success: false, message: 'Local AI is not available' };
      }
      const models = transformersService.getAvailableModels();
      return { success: true, data: models };
    } catch (error) {
      console.error('Error getting available local models:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('change-local-model', async (event, modelId) => {
    try {
      if (!transformersService) {
        return { success: false, message: 'Local AI is not available' };
      }
      const success = await transformersService.changeModel(modelId);
      return { success, data: { modelId } };
    } catch (error) {
      console.error(`Error changing local model to ${modelId}:`, error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('clear-model-cache', async (event) => {
    try {
      if (!transformersService) {
        return { success: false, message: 'Local AI is not available' };
      }
      const success = await transformersService.clearModelCache();
      return { success };
    } catch (error) {
      console.error('Error clearing model cache:', error);
      return { success: false, message: error.message };
    }
  });

  ipcMain.handle('generate-text-with-local-model', async (event, prompt, options) => {
    try {
      if (!transformersService) {
        return { success: false, message: 'Local AI is not available' };
      }
      const text = await transformersService.generate(prompt, options);
      return { success: true, data: { text } };
    } catch (error) {
      console.error('Error generating text with local model:', error);
      return { success: false, message: error.message };
    }
  });
}

// Add process error handlers for better debugging
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', { error });
  dialog.showErrorBox('Error', `An unexpected error occurred: ${error.message}`);
}); 