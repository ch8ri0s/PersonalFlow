// src/electron/handlers/linkedInScraperHandlers.ts
import { ipcMain } from 'electron';
import { BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { LinkedIn2FAHelper } from '../../utils/linkedIn2FAHelper';

/**
 * Register LinkedIn scraper IPC handlers with enhanced 2FA support
 */
export function registerLinkedInScraperHandlers(
  ipcMain: typeof import('electron').ipcMain,
  services: Services
): string[] {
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
    'linkedin:searchProfiles',
    'linkedin:check2FAStatus',
    'linkedin:handle2FAChallenge',
    'linkedin:startDebugSession',
    'linkedin:endDebugSession',
    'linkedin:captureDebugScreenshot',
    'linkedin:getDebugControls',
    'linkedin:searchWithManualSelection',
    'linkedin:validateOnStartup',
    'linkedin:manual-login',
    'linkedin:test-browser-visibility',
    'linkedin:enhanceContact'
  ];
  
  // Get LinkedIn credential status with enhanced validation
  ipcMain.handle('linkedin:getCredentialStatus', async () => {
    try {
      // Get comprehensive credential status including startup validation
      const startupValidation = await services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
      // Check current login status if credentials are accessible
      let isLoggedIn = false;
      if (startupValidation.accessible && services.linkedInScraperService) {
        try {
          isLoggedIn = await services.linkedInScraperService.initialize();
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
        // Additional status info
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
  });
  
  // Get LinkedIn credentials (email only, no password) with enhanced security
  ipcMain.handle('linkedin:getCredentials', async () => {
    try {
      const credentials = await services.linkedInCredentialsService!.getCredentials();
      
      if (!credentials) {
        return null;
      }
      
      return {
        email: credentials.email,
        lastValidated: credentials.lastValidated,
        // Indicate that password is securely stored but not returned
        hasPassword: true,
        passwordLength: credentials.password.length // For UI validation without exposing password
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting LinkedIn credentials:', { error: errorMessage });
      return null;
    }
  });
  
  // Save LinkedIn credentials with comprehensive validation and 2FA support
  ipcMain.handle('linkedin:saveCredentials', async (_, { email, password }) => {
    try {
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
      
      try {
        // Save credentials using the enhanced service
        await services.linkedInCredentialsService!.saveCredentials({
          email,
          password,
          lastValidated: new Date().toISOString()
        });
        
        logger.info('Credentials saved successfully, now performing login validation');
        
        // Attempt login validation with 2FA support
        let loginResult = {
          success: false,
          requires2FA: false,
          message: 'Login validation failed'
        };
        
        try {
          const loginSuccess = await services.linkedInScraperService!.login();
          
          loginResult = {
            success: loginSuccess,
            requires2FA: false, // If we got here, 2FA was completed if required
            message: loginSuccess 
              ? 'Login validation successful' 
              : 'Login validation failed - please check your credentials'
          };
        } catch (loginError) {
          const loginErrorMessage = loginError instanceof Error ? loginError.message : String(loginError);
          logger.warn('Login validation failed after saving credentials:', { error: loginErrorMessage });
          
          // Check if error is 2FA-related
          const is2FAError = loginErrorMessage.toLowerCase().includes('two-factor') || 
                            loginErrorMessage.toLowerCase().includes('verification') ||
                            loginErrorMessage.toLowerCase().includes('challenge') ||
                            loginErrorMessage.toLowerCase().includes('authenticate');
          
          loginResult = {
            success: false,
            requires2FA: is2FAError,
            message: is2FAError 
              ? 'Credentials saved. Please complete 2FA verification in the browser window.'
              : `Login validation failed: ${loginErrorMessage}`
          };
        }
        
        return {
          success: true, // Credentials were saved successfully
          loginValidation: loginResult,
          message: loginResult.success 
            ? 'Credentials saved and login validated successfully' 
            : `Credentials saved but ${loginResult.message}`,
          requires2FA: loginResult.requires2FA,
          timestamp: new Date().toISOString()
        };
        
      } catch (saveError) {
        const saveErrorMessage = saveError instanceof Error ? saveError.message : String(saveError);
        logger.error('Failed to save credentials:', { error: saveErrorMessage });
        
        return {
          success: false,
          message: `Failed to save credentials: ${saveErrorMessage}`,
          validationErrors: {
            general: saveErrorMessage
          }
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error in saveCredentials handler:', { error: errorMessage });
      
      return {
        success: false,
        loginValidation: {
          success: false,
          requires2FA: false,
          message: 'Handler error'
        },
        message: `Failed to save credentials: ${errorMessage}`
      };
    }
  });
  
  // Clear LinkedIn credentials with enhanced cleanup verification
  ipcMain.handle('linkedin:clearCredentials', async () => {
    try {
      logger.info('Clearing LinkedIn credentials with enhanced cleanup');
      
      // Clear from database and keychain
      await services.linkedInCredentialsService!.clearCredentials();
      
      // Logout from LinkedIn session
      try {
        await services.linkedInScraperService!.logout();
      } catch (logoutError) {
        logger.warn('Error during LinkedIn logout (credentials already cleared):', { error: logoutError instanceof Error ? logoutError.message : String(logoutError) });
      }
      
      // Verify credentials were actually cleared
      const verificationStatus = await services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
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
  });
  
  // Manual login validation with enhanced 2FA feedback
  ipcMain.handle('linkedin:validateLogin', async () => {
    try {
      logger.info('Manual login validation requested with enhanced 2FA support');
      
      // Check if credentials exist first
      const credentialStatus = await services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
      if (!credentialStatus.hasCredentials) {
        return {
          success: false,
          message: 'No LinkedIn credentials found. Please add credentials first.',
          requires2FA: false
        };
      }
      
      if (!credentialStatus.accessible) {
        return {
          success: false,
          message: 'LinkedIn credentials are not accessible. Please re-enter your credentials.',
          requires2FA: false
        };
      }
      
      try {
        const loginSuccess = await services.linkedInScraperService!.login();
        
        if (loginSuccess) {
          await services.linkedInCredentialsService!.updateLastValidated();
        }
        
        return {
          success: loginSuccess,
          message: loginSuccess 
            ? 'Login validation successful' 
            : 'Login validation failed - check credentials or complete 2FA if required',
          timestamp: loginSuccess ? new Date().toISOString() : null,
          requires2FA: false // If we got here, 2FA was completed if required
        };
      } catch (loginError) {
        const errorMessage = loginError instanceof Error ? loginError.message : String(loginError);
        logger.error('Error during manual login validation:', { error: errorMessage });
        
        const is2FAError = errorMessage.toLowerCase().includes('two-factor') || 
                          errorMessage.toLowerCase().includes('verification') ||
                          errorMessage.toLowerCase().includes('challenge');
        
        return {
          success: false,
          message: is2FAError 
            ? 'Please complete 2FA verification in the browser window'
            : `Login validation failed: ${errorMessage}`,
          requires2FA: is2FAError
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error in validateLogin handler:', { error: errorMessage });
      
      return {
        success: false,
        message: `Validation error: ${errorMessage}`,
        requires2FA: false
      };
    }
  });

  // Enhanced 2FA status checking
  ipcMain.handle('linkedin:check2FAStatus', async () => {
    try {
      // This would check if there's an active browser window with 2FA challenge
      const has2FAChallenge = services.linkedInScraperService && 
                             await services.linkedInScraperService.isInitialized() &&
                             'check2FAChallenge' in services.linkedInScraperService;
      
      return {
        success: true,
        active2FA: false, // Would be true if actively in 2FA flow
        challenge: null,
        message: '2FA status checked successfully',
        browserWindowOpen: !!services.linkedInScraperService && has2FAChallenge,
        supportedMethods: ['sms', 'authenticator', 'email'] // LinkedIn 2FA methods
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error checking 2FA status:', { error: errorMessage });
      return {
        success: false,
        message: `Failed to check 2FA status: ${errorMessage}`,
        active2FA: false
      };
    }
  });

  // Add startup validation endpoint
  ipcMain.handle('linkedin:validateOnStartup', async () => {
    try {
      logger.info('Performing LinkedIn credential validation on app startup');
      
      const validationResult = await services.linkedInCredentialsService!.validateCredentialsOnStartup();
      
      // If credentials are accessible, also check login session
      let sessionValid = false;
      if (validationResult.accessible && services.linkedInScraperService) {
        try {
          sessionValid = await services.linkedInScraperService.initialize();
        } catch (error) {
          logger.warn('Session validation failed during startup:', { error: error instanceof Error ? error.message : String(error) });
        }
      }
      
      return {
        success: true,
        credentials: validationResult,
        session: {
          valid: sessionValid,
          checked: validationResult.accessible
        },
        message: validationResult.hasCredentials 
          ? (validationResult.accessible 
              ? 'LinkedIn credentials validated successfully'
              : 'LinkedIn credentials found but not accessible')
          : 'No LinkedIn credentials found',
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error during startup validation:', { error: errorMessage });
      
      return {
        success: false,
        message: `Startup validation failed: ${errorMessage}`,
        credentials: {
          hasCredentials: false,
          accessible: false,
          lastValidated: null
        },
        session: {
          valid: false,
          checked: false
        }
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
  
  // Enhanced LinkedIn profile scraping with comprehensive debug support
  ipcMain.handle('linkedin:scrape-profile', async (event, query: string, options: { debugMode?: boolean; visible?: boolean } = {}) => {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      const debugMode = options.debugMode || false;
      const visible = options.visible || debugMode; // Show browser if visible is true OR if debugMode is true
      
      // Progress callback for real-time updates
      const progressCallback = (progress: any) => {
        event.sender.send('linkedin:scrape-progress', progress);
      };

      logger.info(`${debugMode ? 'Enhanced LinkedIn scraping with debug' : 'LinkedIn scraping'}: ${query}`);
      logger.info(`Browser visibility: ${visible ? 'visible' : 'hidden'}`);
      
      // Use the enhanced scraping method with debug capabilities
      const result = await services.linkedInScraperService.scrapeProfile(
        query, 
        visible, // Pass visible instead of debugMode to control browser visibility
        progressCallback
      );

      logger.info('LinkedIn profile scraping completed successfully');
      
      return {
        success: true,
        data: result
      };
    } catch (error) {
      const err = error as Error;
      logger.error('LinkedIn profile scraping failed:', { 
        message: err.message, 
        stack: err.stack,
        query 
      });
      
      // Send error progress update
      event.sender.send('linkedin:scrape-progress', {
        currentStep: 'error',
        message: `Error: ${err.message}`,
        error: err.message
      });
      
      return {
        success: false,
        error: err.message
      };
    }
  });

  // Enhanced scrape profile with debug support and manual selection
  ipcMain.handle('linkedin:scrapeProfileEnhanced', async (_, { query, options = {} }) => {
    const timeoutDuration = 120000; // 2 minutes timeout
    let timeoutId: NodeJS.Timeout | undefined;
    
    try {
      logger.info(`Enhanced LinkedIn scraping with debug: ${query}`);
      logger.info(`Browser visibility: ${options.visible ? 'visible' : 'hidden'}`);
      
      // Get the main window to send progress events
      const mainWindow = require('electron').BrowserWindow.getAllWindows()[0];
      
      // Set up progress callback to emit events to renderer
      const progressCallback = (progress: any) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('linkedin:progress', progress);
        }
      };
      
      // Set up debug callback to emit events to renderer
      const debugCallback = (debugInfo: any) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('linkedin:debug', debugInfo);
        }
      };
      
      // Send initial progress
      progressCallback({
        step: 'initialize',
        message: 'Starting LinkedIn profile enhancement...',
        progress: 0,
        timestamp: Date.now()
      });
      
      // Create a Promise that will race against timeout
      const scrapePromise = new Promise((resolve) => {
        // Use an async IIFE instead of making the executor async
        (async () => {
          try {
            // Add manual selection callback that communicates with UI
            const enhancedOptions = {
              ...options,
              progressCallback,
              debugCallback,
              manualSelectionCallback: async (candidates: any[]) => {
                // Send candidates to UI for selection
                if (mainWindow && !mainWindow.isDestroyed()) {
                  return new Promise((resolveSelection) => {
                    // Send candidates to renderer
                    mainWindow.webContents.send('linkedin:profileCandidates', candidates);
                    
                    // Wait for user selection
                    const handleSelection = (_: any, selectedProfile: any) => {
                      ipcMain.removeListener('linkedin:profileSelected', handleSelection);
                      resolveSelection(selectedProfile);
                    };
                    
                    ipcMain.once('linkedin:profileSelected', handleSelection);
                    
                    // Timeout after 60 seconds
                    setTimeout(() => {
                      ipcMain.removeListener('linkedin:profileSelected', handleSelection);
                      resolveSelection(null);
                    }, 60000);
                  });
                }
                return null;
              }
            };
            
            // Check if we have the enhanced service method
            if (typeof services.linkedInScraperService!.scrapeProfileEnhanced === 'function') {
              progressCallback({
                step: 'scraping',
                message: 'Starting enhanced LinkedIn scraping...',
                progress: 25,
                timestamp: Date.now()
              });
              
              const profile = await services.linkedInScraperService!.scrapeProfileEnhanced(query, enhancedOptions);
              
              if (!profile) {
                progressCallback({
                  step: 'error',
                  message: 'No profile data returned',
                  progress: 0,
                  timestamp: Date.now()
                });
                
                resolve({
                  success: false,
                  error: 'Failed to scrape profile - no data returned'
                });
                return;
              }
              
              progressCallback({
                step: 'complete',
                message: 'Profile enhancement completed successfully',
                progress: 100,
                timestamp: Date.now()
              });
              
              resolve({
                success: true,
                profile: profile,
                debugInfo: profile.debugInfo
              });
            } else {
              // Fallback to regular scraping with progress events
              progressCallback({
                step: 'fallback',
                message: 'Using fallback scraping method...',
                progress: 50,
                timestamp: Date.now()
              });
              
              const profile = await services.linkedInScraperService!.scrapeProfile(query);
              
              if (!profile) {
                progressCallback({
                  step: 'error',
                  message: 'Fallback scraping failed',
                  progress: 0,
                  timestamp: Date.now()
                });
                
                resolve({
                  success: false,
                  error: 'Failed to scrape profile using fallback method'
                });
                return;
              }
              
              progressCallback({
                step: 'complete',
                message: 'Profile scraping completed using fallback method',
                progress: 100,
                timestamp: Date.now()
              });
              
              resolve({
                success: true,
                profile: profile
              });
            }
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            
            progressCallback({
              step: 'error',
              message: `Scraping failed: ${errorMessage}`,
              progress: 0,
              timestamp: Date.now()
            });
            
            resolve({
              success: false,
              error: errorMessage
            });
          }
        })();
      });
      
      // Create timeout promise
      const timeoutPromise = new Promise((resolve) => {
        timeoutId = setTimeout(() => {
          progressCallback({
            step: 'timeout',
            message: 'LinkedIn scraping timed out after 2 minutes',
            progress: 0,
            timestamp: Date.now()
          });
          
          resolve({
            success: false,
            error: 'LinkedIn scraping operation timed out after 2 minutes. Please try again.'
          });
        }, timeoutDuration);
      });
      
      // Race between scraping and timeout
      const result = await Promise.race([scrapePromise, timeoutPromise]);
      
      // Clear timeout if scraping completed first
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      
      return result;
      
    } catch (error) {
      // Clear timeout on error
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('LinkedIn profile scraping failed:', { message: errorMessage, query });
      
      // Send error progress update
      const mainWindow = require('electron').BrowserWindow.getAllWindows()[0];
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('linkedin:progress', {
          step: 'error',
          message: `Fatal error: ${errorMessage}`,
          progress: 0,
          timestamp: Date.now()
        });
      }
      
      return {
        success: false,
        error: errorMessage
      };
    }
  });

  // Start a debug session
  ipcMain.handle('linkedin:startDebugSession', async (_, { query, options = {} }) => {
    try {
      logger.info(`Starting LinkedIn debug session for: ${query}`);
      
      // Check if enhanced service has debug capabilities
      if (typeof services.linkedInScraperService!.startDebugSession === 'function') {
        const session = await services.linkedInScraperService!.startDebugSession(query, options);
        
        return {
          success: true,
          sessionId: session.sessionId,
          message: 'Debug session started successfully'
        };
      } else {
        return {
          success: false,
          message: 'Debug session not supported by current service implementation'
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error starting debug session:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // End a debug session
  ipcMain.handle('linkedin:endDebugSession', async (_, { sessionId }) => {
    try {
      logger.info(`Ending LinkedIn debug session: ${sessionId}`);
      
      if (typeof services.linkedInScraperService!.endDebugSession === 'function') {
        const results = await services.linkedInScraperService!.endDebugSession(sessionId);
        
        return {
          success: true,
          data: results,
          message: 'Debug session ended successfully'
        };
      } else {
        return {
          success: false,
          message: 'Debug session management not supported'
        };
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error ending debug session:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // Capture debug screenshot
  ipcMain.handle('linkedin:captureDebugScreenshot', async (_, { sessionId }) => {
    try {
      if (typeof services.linkedInScraperService!.getDebugControls === 'function') {
        const controls = services.linkedInScraperService!.getDebugControls();
        if (controls) {
          const screenshot = await controls.screenshot();
          
          return {
            success: true,
            data: screenshot,
            message: 'Screenshot captured'
          };
        }
      }
      
      return {
        success: false,
        message: 'Debug controls not available'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error capturing debug screenshot:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // Get debug controls for active session
  ipcMain.handle('linkedin:getDebugControls', async () => {
    try {
      if (typeof services.linkedInScraperService!.getDebugControls === 'function') {
        const controls = services.linkedInScraperService!.getDebugControls();
        
        return {
          success: true,
          hasActiveSession: !!controls,
          message: controls ? 'Debug controls available' : 'No active debug session'
        };
      }
      
      return {
        success: false,
        message: 'Debug functionality not available'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error getting debug controls:', { error: errorMessage });
      return {
        success: false,
        message: errorMessage
      };
    }
  });

  // Search with manual profile selection
  ipcMain.handle('linkedin:searchWithManualSelection', async (_, { query, options = {} }) => {
    try {
      logger.info(`LinkedIn search with manual selection: ${query}`);
      
      // This would trigger the enhanced search with manual selection UI
      const enhancedOptions = {
        debug: true,
        visible: true,
        autoSelectProfile: false,
        confidenceThreshold: 0.9, // High threshold to force manual selection
        ...options
      };
      
      if (typeof services.linkedInScraperService!.scrapeProfileEnhanced === 'function') {
        const result = await services.linkedInScraperService!.scrapeProfileEnhanced(query, enhancedOptions);
        
        return {
          success: true,
          data: result,
          candidates: result?.debugInfo?.profileCandidates || [],
          selectedProfile: result?.debugInfo?.selectedProfile
        };
      }
      
      return {
        success: false,
        message: 'Manual selection not supported by current service'
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Error in manual selection search:', { error: errorMessage });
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
  
  // Enhanced debug handlers for detailed LinkedIn scraping insights
  ipcMain.handle('linkedin:start-debug-session', async (_, query: string, options: any = {}) => {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      // Import the debug service
      const { LinkedInScrapingDebugService } = await import('../../services/LinkedInScrapingDebugService');
      const debugService = new LinkedInScrapingDebugService();

      // Set up manual selection callback to communicate with frontend
      const manualSelectionCallback = async (candidates: any[]) => {
        return new Promise((resolve) => {
          // Send candidates to frontend for selection
          const windows = BrowserWindow.getAllWindows();
          if (windows.length > 0) {
            windows[0].webContents.send('linkedin:debug-manual-selection', candidates);
            
            // Listen for selection response
            const handler = (_: any, selectedCandidate: any) => {
              ipcMain.off('linkedin:debug-selection-response', handler);
              resolve(selectedCandidate);
            };
            ipcMain.once('linkedin:debug-selection-response', handler);
          } else {
            resolve(candidates[0] || null);
          }
        });
      };

      const debugOptions = {
        visible: true,
        autoSelection: false,
        confidenceThreshold: 0.8,
        manualSelectionCallback,
        ...options
      };

      const { sessionId, controls } = await debugService.startDebugSession(query, debugOptions);
      
      logger.info(`LinkedIn debug session started: ${sessionId}`);
      
      return {
        success: true,
        sessionId,
        message: 'Debug session started successfully'
      };

    } catch (error) {
      const err = error as Error;
      logger.error('Failed to start LinkedIn debug session:', { 
        message: err.message, 
        stack: err.stack 
      });
      
      return {
        success: false,
        error: err.message
      };
    }
  });

  // Get debug session info and navigation history
  ipcMain.handle('linkedin:get-debug-session-info', async (_, sessionId: string) => {
    try {
      const { LinkedInScrapingDebugService } = await import('../../services/LinkedInScrapingDebugService');
      const debugService = new LinkedInScrapingDebugService();
      
      const sessionInfo = debugService.getSessionInfo(sessionId);
      if (!sessionInfo) {
        return { success: false, error: 'Debug session not found' };
      }

      return {
        success: true,
        sessionInfo: {
          sessionId: sessionInfo.sessionId,
          query: sessionInfo.query,
          currentStep: sessionInfo.currentStep,
          isPaused: sessionInfo.isPaused,
          navigationHistory: sessionInfo.navigationHistory,
          searchFindings: sessionInfo.searchFindings,
          profileCandidates: sessionInfo.profileCandidates,
          screenshotCount: sessionInfo.screenshots.length,
          startTime: sessionInfo.startTime,
          elapsed: Date.now() - sessionInfo.startTime
        }
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to get debug session info:', { message: err.message });
      return { success: false, error: err.message };
    }
  });

  // Enhanced search with detailed findings
  ipcMain.handle('linkedin:debug-enhanced-search', async (_, sessionId: string, query: string, options: any = {}) => {
    try {
      const { LinkedInScrapingDebugService } = await import('../../services/LinkedInScrapingDebugService');
      const debugService = new LinkedInScrapingDebugService();
      
      const selectedProfile = await debugService.searchProfilesWithManualSelection(sessionId, query, {
        confidenceThreshold: options.confidenceThreshold || 0.8,
        maxCandidates: options.maxCandidates || 10,
        autoSelect: options.autoSelect || false
      });

      const sessionInfo = debugService.getSessionInfo(sessionId);
      const latestFindings = sessionInfo?.searchFindings[sessionInfo.searchFindings.length - 1];

      return {
        success: true,
        selectedProfile,
        findings: latestFindings,
        navigationSteps: sessionInfo?.navigationHistory.length || 0,
        screenshots: sessionInfo?.screenshots.length || 0
      };

    } catch (error) {
      const err = error as Error;
      logger.error('Failed to perform enhanced debug search:', { message: err.message });
      return { success: false, error: err.message };
    }
  });

  // Get all active debug sessions
  ipcMain.handle('linkedin:get-active-debug-sessions', async () => {
    try {
      const { LinkedInScrapingDebugService } = await import('../../services/LinkedInScrapingDebugService');
      const debugService = new LinkedInScrapingDebugService();
      
      const activeSessions = debugService.getActiveSessions();
      
      return {
        success: true,
        sessions: activeSessions
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to get active debug sessions:', { message: err.message });
      return { success: false, error: err.message };
    }
  });

  // End debug session
  ipcMain.handle('linkedin:end-debug-session', async (_, sessionId: string) => {
    try {
      const { LinkedInScrapingDebugService } = await import('../../services/LinkedInScrapingDebugService');
      const debugService = new LinkedInScrapingDebugService();
      
      const summary = await debugService.endDebugSession(sessionId);
      
      return {
        success: true,
        summary
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to end debug session:', { message: err.message });
      return { success: false, error: err.message };
    }
  });

  // Manual selection response handler
  ipcMain.handle('linkedin:debug-selection-response', async (_, selectedCandidate: any) => {
    // This is handled by the promise in start-debug-session
    return { success: true };
  });

  // Clear LinkedIn credentials
  ipcMain.handle('linkedin:clear-credentials', async (): Promise<{ success: boolean }> => {
    try {
      const services = getServices();
      if (!services.linkedInCredentialsService) {
        throw new Error('LinkedIn credentials service not initialized');
      }

      await services.linkedInCredentialsService.clearCredentials();
      logger.info('LinkedIn credentials cleared successfully via IPC');
      
      return { success: true };
    } catch (error: any) {
      logger.error('Error clearing LinkedIn credentials via IPC:', { 
        error: error?.message || String(error),
        stack: error?.stack 
      });
      throw new Error(`Failed to clear credentials: ${error?.message || String(error)}`);
    }
  });

  // Manual LinkedIn login
  ipcMain.handle('linkedin:manual-login', async (): Promise<{ success: boolean; message?: string }> => {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Opening LinkedIn for manual login');
      
      // Initialize the scraper service (this will create a browser window)
      await services.linkedInScraperService.initialize();
      
      // Create a dedicated manual login browser window
      const { BrowserWindow } = require('electron');
      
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
        minimizable: false,
        maximizable: true,
        alwaysOnTop: true, // Keep on top for better visibility
        skipTaskbar: false,
        closable: true
      });
      
      // Force show and focus the manual login window
      logger.info('Forcing manual login window to show and focus');
      manualLoginWindow.show();
      manualLoginWindow.focus();
      manualLoginWindow.moveTop();
      
      // Add a small delay to ensure window is visible
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Log window state for debugging
      logger.info('Manual login window state:', {
        isVisible: manualLoginWindow.isVisible(),
        isFocused: manualLoginWindow.isFocused(),
        isMinimized: manualLoginWindow.isMinimized(),
        bounds: manualLoginWindow.getBounds()
      });
      
      // Navigate to LinkedIn login page
      await manualLoginWindow.loadURL('https://www.linkedin.com/login');
      
      // Add a message to the page to guide the user
      setTimeout(async () => {
        try {
          await manualLoginWindow.webContents.executeJavaScript(`
            // Add PersonalFlow status message
            const statusDiv = document.createElement('div');
            statusDiv.id = 'personalflow-manual-login';
            statusDiv.innerHTML = 'PersonalFlow CRM: Please manually enter your LinkedIn credentials and complete any required verification.';
            statusDiv.style.cssText = \`
              position: fixed;
              top: 10px;
              left: 50%;
              transform: translateX(-50%);
              background: #0073b1;
              color: white;
              padding: 12px 20px;
              border-radius: 6px;
              z-index: 10000;
              font-family: Arial, sans-serif;
              font-size: 14px;
              box-shadow: 0 4px 12px rgba(0,0,0,0.2);
              max-width: 400px;
              text-align: center;
            \`;
            
            // Remove any existing status messages
            const existingStatus = document.getElementById('personalflow-manual-login');
            if (existingStatus) existingStatus.remove();
            
            document.body.appendChild(statusDiv);
            
            // Auto-remove after 10 seconds
            setTimeout(() => {
              if (statusDiv.parentNode) {
                statusDiv.style.transition = 'opacity 0.5s';
                statusDiv.style.opacity = '0';
                setTimeout(() => {
                  if (statusDiv.parentNode) statusDiv.remove();
                }, 500);
              }
            }, 10000);
          `);
        } catch (error) {
          // Ignore script injection errors
          logger.warn('Could not inject status message into LinkedIn page');
        }
      }, 2000);
      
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
  });

  // Test browser window visibility
  ipcMain.handle('linkedin:test-browser-visibility', async (): Promise<{ success: boolean; message?: string }> => {
    try {
      const services = getServices();
      if (!services.linkedInScraperService) {
        throw new Error('LinkedIn scraper service not initialized');
      }

      logger.info('Testing browser window visibility via IPC handler');
      
      // Call the test method on the service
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
  });

  // Enhanced contact enrichment
  ipcMain.handle('linkedin:enhanceContact', async (_, contactData: any) => {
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

      // Check if enhanced scraping method is available (type guard)
      const hasEnhancedMethod = 'scrapeProfileEnhanced' in services.linkedInScraperService && 
                               typeof services.linkedInScraperService.scrapeProfileEnhanced === 'function';

      let result: any;

      if (hasEnhancedMethod) {
        // Use the enhanced scraping method with progress callback
        result = await (services.linkedInScraperService as any).scrapeProfileEnhanced(searchQuery, {
          debug: true,
          visible: false,
          progressCallback: (progress: any) => {
            // Emit progress updates to frontend
            logger.info('LinkedIn enhancement progress:', progress);
          }
        });
      } else {
        // Fallback to regular scraping method
        logger.info('Using fallback scraping method');
        const profile = await services.linkedInScraperService.scrapeProfile(searchQuery, false);
        
        result = {
          success: !!profile,
          profile: profile,
          timing: null
        };
      }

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
        throw new Error(result.error || 'LinkedIn enhancement failed');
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
  });

  logger.info('LinkedIn scraper IPC handlers initialized');

  return registeredEvents;
}