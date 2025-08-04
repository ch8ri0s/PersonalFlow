// src/electron/handlers/linkedInScraperHandlers.ts
import { ipcMain } from 'electron';
import { BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { LinkedIn2FAHelper } from '../../utils/linkedIn2FAHelper';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * LinkedIn scraper service wrapper for HandlerFactory
 */
class LinkedInScraperServiceWrapper {
  constructor(private services: Services) {
    if (!services.linkedInScraperService) {
      throw new Error('LinkedIn scraper service not initialized');
    }
  }

  async getCredentialStatus() {
    try {
      // Get comprehensive credential status including startup validation
      const startupValidation = await this.services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
      // Check current login status if credentials are accessible
      let isLoggedIn = false;
      if (startupValidation.accessible && this.services.linkedInScraperService) {
        try {
          isLoggedIn = await this.services.linkedInScraperService.initialize();
        } catch (error) {
          logger.warn('Failed to check login status during credential status check:', { error: error instanceof Error ? error.message : String(error) });
        }
      }
      
      return {
        hasCredentials: startupValidation.hasCredentials,
        accessible: startupValidation.accessible,
        isLoggedIn,
        lastChecked: startupValidation.lastValidated,
        email: startupValidation.email,
        supports2FA: true,
        credentialIntegrity: startupValidation.accessible ? 'valid' : 'invalid'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting LinkedIn credential status:', { error: errorMessage });
      return {
        hasCredentials: false,
        accessible: false,
        isLoggedIn: false,
        lastChecked: null,
        supports2FA: true,
        credentialIntegrity: 'unknown',
        error: errorMessage
      };
    }
  }

  async getCredentials() {
    try {
      const credentials = await this.services.linkedInCredentialsService!.getCredentials();
      
      if (!credentials) {
        return null;
      }
      
      return {
        email: credentials.email,
        lastValidated: credentials.lastValidated,
        hasPassword: true,
        passwordLength: credentials.password.length
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting LinkedIn credentials:', { error: errorMessage });
      return null;
    }
  }

  async saveCredentials(credentials: { email: string; password: string }) {
    try {
      const { email, password } = credentials;
      
      if (!email || !password) {
        return {
          success: false,
          message: 'Email and password are required',
          validationErrors: {
            email: !email ? 'Email is required' : null,
            password: !password ? 'Password is required' : null
          }
        };
      }
      
      logger.info('Saving LinkedIn credentials with comprehensive validation');
      
      // Enhanced input validation
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return {
          success: false,
          message: 'Please enter a valid email address',
          validationErrors: {
            email: 'Invalid email format'
          }
        };
      }
      
      if (password.length < 8) {
        return {
          success: false,
          message: 'Password must be at least 8 characters long',
          validationErrors: {
            password: 'Password too short (minimum 8 characters)'
          }
        };
      }
      
      // Save credentials using the enhanced service
      await this.services.linkedInCredentialsService!.saveCredentials({
        email,
        password,
        lastValidated: new Date().toISOString()
      });
      
      logger.info('Credentials saved successfully, now performing login validation');
      
      // Attempt login validation
      let loginResult = {
        success: false,
        requires2FA: false,
        message: 'Login validation failed'
      };
      
      try {
        const loginSuccess = await this.services.linkedInScraperService!.login();
        
        loginResult = {
          success: loginSuccess,
          requires2FA: false,
          message: loginSuccess 
            ? 'Login validation successful' 
            : 'Login validation failed - please check your credentials'
        };
      } catch (loginError) {
        const loginErrorMessage = loginError instanceof Error ? loginError.message : String(loginError);
        logger.warn('Login validation failed after saving credentials:', { error: loginErrorMessage });
        
        const is2FAError = loginErrorMessage.toLowerCase().includes('two-factor') || 
                          loginErrorMessage.toLowerCase().includes('verification') ||
                          loginErrorMessage.toLowerCase().includes('challenge');
        
        loginResult = {
          success: false,
          requires2FA: is2FAError,
          message: is2FAError 
            ? 'Credentials saved. Please complete 2FA verification in the browser window.'
            : `Login validation failed: ${loginErrorMessage}`
        };
      }
      
      return {
        success: true,
        loginValidation: loginResult,
        message: loginResult.success 
          ? 'Credentials saved and login validated successfully' 
          : `Credentials saved but ${loginResult.message}`,
        requires2FA: loginResult.requires2FA,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error saving LinkedIn credentials:', { error: errorMessage });
      
      return {
        success: false,
        message: `Failed to save credentials: ${errorMessage}`,
        validationErrors: {
          general: errorMessage
        }
      };
    }
  }

  async clearCredentials() {
    try {
      logger.info('Clearing LinkedIn credentials with enhanced cleanup');
      
      // Clear from database and keychain
      await this.services.linkedInCredentialsService!.clearCredentials();
      
      // Logout from LinkedIn session
      try {
        await this.services.linkedInScraperService!.logout();
      } catch (logoutError) {
        logger.warn('Error during LinkedIn logout (credentials already cleared):', { error: logoutError instanceof Error ? logoutError.message : String(logoutError) });
      }
      
      // Verify credentials were actually cleared
      const verificationStatus = await this.services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
      if (verificationStatus.hasCredentials) {
        logger.error('Credentials appear to still exist after clearing');
        return {
          success: false,
          message: 'Failed to completely clear credentials - please try again',
          verified: false
        };
      }
      
      return {
        success: true,
        message: 'LinkedIn credentials cleared successfully',
        verified: true,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error clearing LinkedIn credentials:', { error: errorMessage });
      return {
        success: false,
        message: `Failed to clear credentials: ${errorMessage}`,
        verified: false
      };
    }
  }

  async scrapeProfile(query: string) {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Basic LinkedIn profile scraping:', { query });

      const result = await services.linkedInScraperService.scrapeProfile(query);

      return {
        success: !!result,
        profile: result || null,
        timing: {
          total: 0
        }
      };
    } catch (error: any) {
      logger.error('LinkedIn profile scraping failed:', { 
        message: error?.message || String(error),
        stack: error?.stack,
        query 
      });
      throw new Error(`Profile scraping failed: ${error?.message || String(error)}`);
    }
  }

  async enhanceContact(contactData: any) {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Enhancing contact via LinkedIn scraping:', { 
        contactId: contactData.id,
        contactName: `${contactData.first_name} ${contactData.last_name}`.trim()
      });

      // Build search query from contact data
      const searchQuery = [
        contactData.first_name,
        contactData.last_name,
        contactData.company,
        contactData.job_title
      ].filter(Boolean).join(' ');

      if (!searchQuery.trim()) {
        throw new Error('Insufficient contact data for LinkedIn search');
      }

      // Use regular scraping method
      const profile = await services.linkedInScraperService.scrapeProfile(searchQuery, false);
      
      const result = {
        success: !!profile,
        profile: profile,
        timing: null
      };

      if (result.success && result.profile) {
        logger.info('LinkedIn enhancement successful:', { 
          profile: result.profile,
          timing: result.timing
        });

        return {
          success: true,
          profile: result.profile,
          timing: result.timing,
          enhancedFields: {
            linkedin: result.profile.profileUrl || result.profile.url,
            headline: result.profile.headline,
            company: result.profile.company?.name || result.profile.company,
            title: result.profile.title || result.profile.jobTitle,
            location: result.profile.location?.name || result.profile.location
          }
        };
      } else {
        throw new Error('LinkedIn enhancement failed');
      }
    } catch (error: any) {
      logger.error('Error enhancing contact with LinkedIn:', { 
        error: error?.message || String(error),
        stack: error?.stack,
        contactId: contactData?.id
      });
      return {
        success: false,
        error: error?.message || String(error)
      };
    }
  }

  async manualLogin() {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Opening LinkedIn for manual login');
      
      // Initialize the scraper service
      await services.linkedInScraperService.initialize();
      
      // Create a dedicated manual login browser window
      const manualLoginWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        show: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          partition: 'persist:linkedin',
          webSecurity: true
        },
        title: 'LinkedIn Manual Login - PersonalFlow CRM',
        resizable: true,
        alwaysOnTop: true,
        closable: true
      });
      
      // Show and focus the manual login window
      manualLoginWindow.show();
      manualLoginWindow.focus();
      
      // Navigate to LinkedIn login page
      await manualLoginWindow.loadURL('https://www.linkedin.com/login');
      
      return {
        success: true,
        message: 'LinkedIn manual login window opened and focused. Please complete login manually.'
      };
    } catch (error: any) {
      logger.error('Error opening manual LinkedIn login:', { 
        error: error?.message || String(error),
        stack: error?.stack 
      });
      return {
        success: false,
        message: `Failed to open manual login: ${error?.message || String(error)}`
      };
    }
  }

  async testBrowserVisibility() {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Testing browser window visibility');
      
      const result = await services.linkedInScraperService.testBrowserVisibility();
      
      return {
        success: result,
        message: result 
          ? 'Browser visibility test started - check if you can see the test window!' 
          : 'Browser visibility test failed - check logs for details'
      };
    } catch (error: any) {
      logger.error('Error testing browser visibility:', { 
        error: error?.message || String(error),
        stack: error?.stack 
      });
      return {
        success: false,
        message: `Browser visibility test failed: ${error?.message || String(error)}`
      };
    }
  }
}

/**
 * Register LinkedIn scraper IPC handlers with enhanced 2FA support using HandlerFactory pattern
 */
export function registerLinkedInScraperHandlers(
  ipcMain: typeof import('electron').ipcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];
  const wrapper = new LinkedInScraperServiceWrapper(services);

  // Get LinkedIn credential status with enhanced validation
  const getCredentialStatusEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:getCredentialStatus',
    () => wrapper.getCredentialStatus(),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Get Credential Status'
    }
  );
  registeredEvents.push(getCredentialStatusEvent);

  // Get LinkedIn credentials (email only, no password) with enhanced security
  const getCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:getCredentials',
    () => wrapper.getCredentials(),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Get Credentials'
    }
  );
  registeredEvents.push(getCredentialsEvent);

  // Save LinkedIn credentials with comprehensive validation
  const saveCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:saveCredentials',
    (credentials: { email: string; password: string }) => wrapper.saveCredentials(credentials),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Save Credentials',
      requiredParams: ['credentials'],
      validateParams: (args) => {
        const [credentials] = args;
        return credentials && typeof credentials === 'object' &&
               typeof credentials.email === 'string' && credentials.email.length > 0 &&
               typeof credentials.password === 'string' && credentials.password.length > 0;
      }
    }
  );
  registeredEvents.push(saveCredentialsEvent);

  // Clear LinkedIn credentials with enhanced cleanup
  const clearCredentialsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:clearCredentials',
    () => wrapper.clearCredentials(),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Clear Credentials'
    }
  );
  registeredEvents.push(clearCredentialsEvent);

  // Basic LinkedIn profile scraping
  const scrapeProfileEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:scrapeProfile',
    (query: string) => wrapper.scrapeProfile(query),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Scrape Profile',
      requiredParams: ['query'],
      validateParams: (args) => {
        const [query] = args;
        return typeof query === 'string' && query.trim().length > 0;
      }
    }
  );
  registeredEvents.push(scrapeProfileEvent);

  // Enhanced contact enrichment
  const enhanceContactEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:enhanceContact',
    (contactData: any) => wrapper.enhanceContact(contactData),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Enhance Contact',
      requiredParams: ['contactData'],
      validateParams: (args) => {
        const [contactData] = args;
        return contactData && typeof contactData === 'object' &&
               (contactData.first_name || contactData.last_name);
      }
    }
  );
  registeredEvents.push(enhanceContactEvent);

  // Manual LinkedIn login
  const manualLoginEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:manual-login',
    () => wrapper.manualLogin(),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Manual Login'
    }
  );
  registeredEvents.push(manualLoginEvent);

  // Test browser window visibility
  const testBrowserVisibilityEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'linkedin:test-browser-visibility',
    () => wrapper.testBrowserVisibility(),
    {
      context: 'LinkedIn Scraper Handler',
      operation: 'Test Browser Visibility'
    }
  );
  registeredEvents.push(testBrowserVisibilityEvent);

  logger.info('LinkedIn scraper handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });

  return registeredEvents;
}