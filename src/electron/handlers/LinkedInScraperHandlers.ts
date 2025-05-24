// src/electron/handlers/linkedInScraperHandlers.ts
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';

/**
 * Register LinkedIn scraper IPC handlers
 */
export function registerLinkedInScraperHandlers(ipcMain: IpcMain, services: Services): string[] {
  if (!services.linkedInScraperService) {
    throw new Error('LinkedIn scraper service not initialized');
  }
  
  const registeredEvents = [
    'linkedin:getCredentialStatus',
    'linkedin:getCredentials',
    'linkedin:saveCredentials',
    'linkedin:clearCredentials',
    'linkedin:testLogin',
    'linkedin:startOAuthFlow',
    'linkedin:scrapeProfile',
    'linkedin:scrapeProfileDebug',
    'linkedin:scrapeProfileEnhanced',
    'linkedin:getScrapingProgress',
    'linkedin:searchProfiles'
  ];
  
  // Get LinkedIn credential status
  ipcMain.handle('linkedin:getCredentialStatus', async () => {
    try {
      const isLoggedIn = await services.linkedInScraperService!.initialize();
      const credentials = await services.linkedInScraperService!.getCredentials();
      
      return {
        hasCredentials: !!credentials,
        isLoggedIn,
        lastChecked: credentials?.lastValidated || null
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting LinkedIn credential status:', { error: errorMessage });
      return {
        hasCredentials: false,
        isLoggedIn: false,
        lastChecked: null
      };
    }
  });
  
  // Get LinkedIn credentials (email only, no password)
  ipcMain.handle('linkedin:getCredentials', async () => {
    try {
      const credentials = await services.linkedInScraperService!.getCredentials();
      
      if (!credentials) {
        return null;
      }
      
      return {
        email: credentials.email,
        // Don't return password for security
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting LinkedIn credentials:', { error: errorMessage });
      return null;
    }
  });
  
  // Save LinkedIn credentials
  ipcMain.handle('linkedin:saveCredentials', async (_, { email, password }) => {
    try {
      if (!email || !password) {
        return {
          success: false,
          message: 'Email and password are required'
        };
      }
      
      const loginSuccess = await services.linkedInScraperService!.setCredentials(email, password);
      
      return {
        success: loginSuccess,
        message: loginSuccess 
          ? 'Credentials saved and login successful' 
          : 'Credentials saved but login failed'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error saving LinkedIn credentials:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  
  // Clear LinkedIn credentials
  ipcMain.handle('linkedin:clearCredentials', async () => {
    try {
      await services.linkedInScraperService!.logout();
      
      return {
        success: true
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error clearing LinkedIn credentials:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  
  // Test LinkedIn login
  ipcMain.handle('linkedin:testLogin', async () => {
    try {
      const loginSuccess = await services.linkedInScraperService!.login();
      
      return {
        success: loginSuccess,
        message: loginSuccess 
          ? 'Login successful' 
          : 'Login failed'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error testing LinkedIn login:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // LinkedIn OAuth flow (recommended approach)
  ipcMain.handle('linkedin:startOAuthFlow', async () => {
    try {
      // This would require adding LinkedInOAuthService to your services
      // const oauthService = new LinkedInOAuthService(services.settingsService);
      // const result = await oauthService.authenticateUser();
      
      // For now, return a placeholder
      return {
        success: false,
        message: 'OAuth flow not yet implemented - use LinkedIn API integration instead'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error starting LinkedIn OAuth flow:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  
  // Scrape a LinkedIn profile with debug support
  ipcMain.handle('linkedin:scrapeProfile', async (_, profileUrl, options = {}) => {
    try {
      logger.info(`Scraping LinkedIn profile: ${profileUrl}`);
      
      // Support debug mode
      const profile = await services.linkedInScraperService!.scrapeProfile(profileUrl);
      
      if (!profile) {
        return {
          success: false,
          message: 'Failed to scrape profile'
        };
      }
      
      return {
        success: true,
        data: profile
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error scraping LinkedIn profile:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      } as ServiceResult<any>;
    }
  });

  // Enhanced scrape profile with progress and debug support
  ipcMain.handle('linkedin:scrapeProfileEnhanced', async (_, { query, options = {} }) => {
    try {
      logger.info(`Enhanced LinkedIn scraping: ${query}`);
      
      // Check if we have the enhanced service method
      if (typeof services.linkedInScraperService!.scrapeProfileEnhanced === 'function') {
        const profile = await services.linkedInScraperService!.scrapeProfileEnhanced(query, options);
        
        if (!profile) {
          return {
            success: false,
            message: 'Failed to scrape profile'
          };
        }
        
        return {
          success: true,
          data: profile
        };
      } else {
        // Fallback to regular scraping
        const profile = await services.linkedInScraperService!.scrapeProfile(query);
        
        if (!profile) {
          return {
            success: false,
            message: 'Failed to scrape profile'
          };
        }
        
        return {
          success: true,
          data: profile
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error in enhanced LinkedIn scraping:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // Get scraping progress
  ipcMain.handle('linkedin:getScrapingProgress', async () => {
    try {
      if (typeof services.linkedInScraperService!.getCurrentProgress === 'function') {
        const progress = services.linkedInScraperService!.getCurrentProgress();
        return {
          success: true,
          data: progress
        };
      }
      
      return {
        success: false,
        message: 'Progress tracking not supported'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting scraping progress:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });
  
  // Search for LinkedIn profiles
  ipcMain.handle('linkedin:searchProfiles', async (_, query) => {
    try {
      if (!query) {
        return {
          success: false,
          message: 'Search query is required'
        };
      }
      
      logger.info(`Searching LinkedIn profiles for: ${query}`);
      
      // For now, just use the scrapeProfile method which already includes search capability
      const profile = await services.linkedInScraperService!.scrapeProfile(query);
      
      if (!profile) {
        return {
          success: false,
          message: 'No profiles found'
        };
      }
      
      return {
        success: true,
        data: [profile] // Return as array for future expansion
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error searching LinkedIn profiles:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      } as ServiceResult<any>;
    }
  });
  
  return registeredEvents;
}