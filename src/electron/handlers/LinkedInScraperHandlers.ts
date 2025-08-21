// src/electron/handlers/linkedInScraperHandlers.ts
import { BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  ErrorMigrationHelpers,
  safeExecute,
} from '../../utils/modernErrorHandling';

/**
 * LinkedIn scraper service wrapper for HandlerFactory
 */
class LinkedInScraperServiceWrapper {
  constructor(private services: Services) {
    const serviceCheck = ErrorMigrationHelpers.requireService(
      services.linkedInScraperService,
      'LinkedInScraperService',
      { service: 'LinkedInScraperHandlers', operation: 'constructor' }
    );
    if (typeof serviceCheck !== 'object') {
      throw new Error(serviceCheck.error!);
    }
  }

  async getCredentialStatus(): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        // Public scraping mode - no credentials needed
        logger.info('LinkedIn public scraping mode - credentials not required');

        // Check if scraper service is initialized
        let isInitialized = false;
        if (this.services.linkedInScraperService) {
          try {
            const initResult =
              await this.services.linkedInScraperService!.initialize();
            isInitialized = initResult.success && initResult.data;
          } catch (error) {
            logger.warn('Failed to initialize scraper service:', {
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }

        return {
          hasCredentials: false, // Public scraping mode
          accessible: true, // Always accessible for public scraping
          isLoggedIn: false, // Public scraping doesn't require login
          lastChecked: new Date().toISOString(),
          email: null, // No credentials in public mode
          supports2FA: false, // Not applicable for public scraping
          credentialIntegrity: 'not_required', // Public scraping mode
          scrapingMode: 'public',
          serviceInitialized: isInitialized,
        };
      },
      {
        service: 'LinkedInScraperHandlers',
        operation: 'getCredentialStatus',
      }
    );
  }

  async getCredentials(): Promise<ServiceResult<any>> {
    return createSuccessResult(null, {
      service: 'LinkedInScraperHandlers',
      operation: 'getCredentials',
      context: 'Public scraping mode - credentials not used',
    });
  }

  // Credential saving removed - using public scraping only

  // Credential clearing removed - using public scraping only

  async scrapeProfile(query: string): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.linkedInScraperService,
          'LinkedInScraperService',
          { service: 'LinkedInScraperHandlers', operation: 'scrapeProfile' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }

        const queryCheck = ErrorMigrationHelpers.requireParam(
          query,
          'Search query',
          { service: 'LinkedInScraperHandlers', operation: 'scrapeProfile' }
        );
        if (typeof queryCheck === 'object' && 'error' in queryCheck) {
          throw new Error(queryCheck.error!);
        }

        logger.info('Basic LinkedIn profile scraping:', { query });

        const result =
          await services.linkedInScraperService!.scrapeProfile(query);

        return {
          success: result.success,
          profile: result.success ? result.data : null,
          timing: {
            total: 0,
          },
        };
      },
      {
        service: 'LinkedInScraperHandlers',
        operation: 'scrapeProfile',
      }
    );
  }

  async enhanceContact(contactData: any): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.linkedInScraperService,
          'LinkedInScraperService',
          { service: 'LinkedInScraperHandlers', operation: 'enhanceContact' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }

        logger.info('Enhancing contact via LinkedIn scraping:', {
          contactId: contactData.id,
          contactName:
            `${contactData.first_name} ${contactData.last_name}`.trim(),
        });

        // Build search query from contact data
        const searchQuery = [
          contactData.first_name,
          contactData.last_name,
          contactData.company,
          contactData.job_title,
        ]
          .filter(Boolean)
          .join(' ');

        const queryValidation = ErrorMigrationHelpers.validateCondition(
          searchQuery.trim().length > 0,
          'Insufficient contact data for LinkedIn search',
          { service: 'LinkedInScraperHandlers', operation: 'enhanceContact' }
        );
        if (queryValidation && 'error' in queryValidation) {
          throw new Error(queryValidation.error!);
        }

        // Use regular scraping method
        const profileResult = await services.linkedInScraperService!.scrapeProfile(
          searchQuery,
          false
        );

        if (!profileResult.success) {
          throw new Error(profileResult.error || 'Failed to scrape LinkedIn profile');
        }

        const result = {
          success: true,
          profile: profileResult.data!,
          timing: null,
        };

        if (result.success && result.profile) {
          logger.info('LinkedIn enhancement successful:', {
            profile: result.profile,
            timing: result.timing,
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
              location:
                result.profile.location?.name || result.profile.location,
            },
          };
        } else {
          throw new Error(
            'LinkedIn enhancement failed - no profile data returned'
          );
        }
      },
      {
        service: 'LinkedInScraperHandlers',
        operation: 'enhanceContact',
      }
    );
  }

  async manualLogin(): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.linkedInScraperService,
          'LinkedInScraperService',
          { service: 'LinkedInScraperHandlers', operation: 'manualLogin' }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }

        logger.info('Opening LinkedIn for manual login');

        // Initialize the scraper service
        const initResult = await services.linkedInScraperService!.initialize();
        if (!initResult.success) {
          throw new Error(initResult.error || 'Failed to initialize LinkedIn scraper service');
        }

        // Create a dedicated manual login browser window
        const manualLoginWindow = new BrowserWindow({
          width: 1200,
          height: 800,
          show: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            partition: 'persist:linkedin',
            webSecurity: true,
          },
          title: 'LinkedIn Manual Login - PersonalFlow CRM',
          resizable: true,
          alwaysOnTop: true,
          closable: true,
        });

        // Show and focus the manual login window
        manualLoginWindow.show();
        manualLoginWindow.focus();

        // Navigate to LinkedIn login page
        await manualLoginWindow.loadURL('https://www.linkedin.com/login');

        return {
          success: true,
          message:
            'LinkedIn manual login window opened and focused. Please complete login manually.',
        };
      },
      {
        service: 'LinkedInScraperHandlers',
        operation: 'manualLogin',
      }
    );
  }

  async testBrowserVisibility(): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        const services = getServices();
        const serviceCheck = ErrorMigrationHelpers.requireService(
          services.linkedInScraperService,
          'LinkedInScraperService',
          {
            service: 'LinkedInScraperHandlers',
            operation: 'testBrowserVisibility',
          }
        );
        if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
          throw new Error(serviceCheck.error!);
        }

        logger.info('Testing browser window visibility');

        const result =
          await services.linkedInScraperService!.testBrowserVisibility();

        return {
          success: result.success,
          message: result.success
            ? 'Browser visibility test started - check if you can see the test window!'
            : `Browser visibility test failed - ${result.error || 'check logs for details'}`,
        };
      },
      {
        service: 'LinkedInScraperHandlers',
        operation: 'testBrowserVisibility',
      }
    );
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
      operation: 'Get Credential Status',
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
      operation: 'Get Credentials',
    }
  );
  registeredEvents.push(getCredentialsEvent);

  // LinkedIn credentials saving removed - using public scraping only

  // Clear LinkedIn credentials with enhanced cleanup
  // LinkedIn credentials clearing removed - using public scraping only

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
      },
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
        return (
          contactData &&
          typeof contactData === 'object' &&
          (contactData.first_name || contactData.last_name)
        );
      },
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
      operation: 'Manual Login',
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
      operation: 'Test Browser Visibility',
    }
  );
  registeredEvents.push(testBrowserVisibilityEvent);

  logger.info(
    'LinkedIn scraper handlers registered successfully using HandlerFactory:',
    {
      events: registeredEvents,
    }
  );

  return registeredEvents;
}
