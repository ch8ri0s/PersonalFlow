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
    'linkedin:scrapeProfile',
    'linkedin:searchProfiles'
  ];
  
  // Get LinkedIn credential status
  ipcMain.handle('linkedin:getCredentialStatus', async () => {
    try {
      const isLoggedIn = await services.linkedInScraperService!.initialize();
      const settings = await services.settingsService!.getAll();
      
      return {
        hasCredentials: !!settings.linkedinCredentials,
        isLoggedIn,
        lastChecked: settings.linkedinLastChecked || null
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
      const settings = await services.settingsService!.getAll();
      
      if (!settings.linkedinCredentials) {
        return null;
      }
      
      const credentials = JSON.parse(settings.linkedinCredentials);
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
      
      // Update last checked timestamp
      await services.settingsService!.update({
        linkedinLastChecked: new Date().toISOString()
      });
      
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
      // First log out
      await services.linkedInScraperService!.logout();
      
      // Then clear credentials from settings
      await services.settingsService!.update({
        linkedinCredentials: null
      });
      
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
      
      // Update last checked timestamp
      await services.settingsService!.update({
        linkedinLastChecked: new Date().toISOString()
      });
      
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
  
  // Scrape a LinkedIn profile
  ipcMain.handle('linkedin:scrapeProfile', async (_, profileUrl) => {
    try {
      logger.info(`Scraping LinkedIn profile: ${profileUrl}`);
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