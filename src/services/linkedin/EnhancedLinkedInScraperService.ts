// src/services/EnhancedLinkedInScraperService.ts
import { app, session, BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from '../../utils/logger';
import { DatabaseService } from '../../types/services';
import { LinkedInScrapingDebugService, ProfileCandidate, DebugControls } from './LinkedInScrapingDebugService';
import SettingsService from '../SettingsService';

// Import setTimeout for proper global scope usage
const { setTimeout } = global;

export interface ScrapingProgress {
  step: string;
  message: string;
  progress: number; // 0-100
  detail?: string;
  timestamp: number;
}

export interface ScrapingDebugInfo {
  url?: string;
  screenshot?: string;
  html?: string;
  cookies?: any[];
  networkRequests?: string[];
  errors?: string[];
  twoFactorInfo?: any;
  twoFactorChallenge?: any;
  profileCandidates?: ProfileCandidate[];
  selectedProfile?: ProfileCandidate;
}

export interface ProgressCallback {
  (progress: ScrapingProgress): void;
}

export interface DebugCallback {
  (debugInfo: ScrapingDebugInfo): void;
}

export interface ManualSelectionCallback {
  (candidates: ProfileCandidate[]): Promise<ProfileCandidate | null>;
}

interface ScrapedProfile {
  profileUrl?: string;
  company?: { name: string };
  headline?: string;
  location?: { name: string };
  industry?: string;
  email?: string;
  phone?: string;
  firstName: string;
  lastName: string;
  title?: string;
  debugInfo?: ScrapingDebugInfo;
}

interface ScrapingOptions {
  debug?: boolean;
  visible?: boolean;
  progressCallback?: ProgressCallback;
  debugCallback?: DebugCallback;
  manualSelectionCallback?: ManualSelectionCallback;
  timeout?: number;
  confidenceThreshold?: number;
  autoSelectProfile?: boolean;
  maxCandidates?: number;
}

/**
 * Enhanced LinkedIn Scraper with advanced debug capabilities and manual profile selection
 */
export class EnhancedLinkedInScraperService {
  private settingsService: SettingsService;
  private debugService: LinkedInScrapingDebugService;
  private cacheDir: string;
  private cookiesPath: string;
  private isLoggedIn: boolean = false;
  private browser: BrowserWindow | null = null;
  private debugInfo: ScrapingDebugInfo = {};
  private currentProgress: ScrapingProgress | null = null;
  private activeDebugSession: string | null = null;
  
  constructor(settingsService: SettingsService) {
    this.settingsService = settingsService;
    this.debugService = new LinkedInScrapingDebugService();
    // Initialize cacheDir lazily to avoid calling app.getPath before app is ready
    this.cacheDir = '';
    this.cookiesPath = '';
  }

  /**
   * Get the cache directory path, initializing it if needed
   */
  private getCacheDir(): string {
    if (!this.cacheDir) {
      this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
      this.cookiesPath = path.join(this.cacheDir, 'linkedin_cookies.json');
      
      // Create cache directory if it doesn't exist
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
    }
    return this.cacheDir;
  }

  /**
   * Enhanced profile scraping with manual selection and debug support
   */
  async scrapeProfileEnhanced(
    query: string,
    options: {
      debug?: boolean;
      visible?: boolean;
      progressCallback?: (progress: any) => void;
      debugCallback?: (debugInfo: any) => void;
    } = {}
  ): Promise<any> {
    const startTime = Date.now();
    logger.info(`Enhanced LinkedIn scraping with debug: ${query}`);
    logger.info(`Browser visibility: ${options.visible ? 'visible' : 'hidden'}`);
    
    try {
      const updateProgress = (step: string, message: string, progress: number) => {
        const progressData = { step, message, progress, timestamp: Date.now() };
        if (options.progressCallback) {
          options.progressCallback(progressData);
        }
        this.currentProgress = progressData;
      };

      updateProgress('initialize', 'Starting enhanced scraping...', 5);
      
      // Public scraping mode - no credentials required
      updateProgress('initialize', 'Initializing public LinkedIn scraping...', 10);

      updateProgress('setup', 'Setting up browser session...', 15);
      
      // Initialize browser if not already done
      if (!this.browser) {
        await this.initialize();
      }

      updateProgress('login', 'Checking login status...', 20);
      
      // Check if already logged in or login
      if (!this.isLoggedIn) {
        updateProgress('login', 'Logging into LinkedIn...', 25);
        const loginSuccess = await this.login();
        if (!loginSuccess) {
          throw new Error('Failed to login to LinkedIn');
        }
      } else {
        updateProgress('login', 'Already logged in to LinkedIn', 30);
      }

      // Skip problematic debug session - go directly to enhanced search
      updateProgress('search', 'Searching for profiles with enhanced method...', 40);
      
      let profileData = null;
      
      // Use enhanced search directly (which uses existing login session)
      try {
        profileData = await this.performEnhancedSearch(query, updateProgress);
      } catch (error) {
        logger.warn(`Enhanced search failed: ${(error as Error).message}`);
        
        // Fall back to basic search
        updateProgress('search', 'Falling back to basic search...', 60);
        profileData = await this.performRegularSearch(query);
      }

      if (profileData) {
        updateProgress('complete', 'Profile data extracted successfully', 100);
        
        const totalTime = Date.now() - startTime;
        logger.info(`Enhanced LinkedIn scraping completed in ${totalTime}ms`);
        
        return {
          success: true,
          profile: profileData,
          timing: {
            totalTime,
            steps: 'Enhanced scraping with improved reliability'
          }
        };
      } else {
        throw new Error('No profile data found');
      }

    } catch (error) {
      logger.error('Enhanced LinkedIn scraping failed:', { error: error instanceof Error ? error.message : String(error) });
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const updateProgress = (step: string, message: string, progress: number) => {
        const progressData = { step, message, progress, timestamp: Date.now() };
        if (options.progressCallback) {
          options.progressCallback(progressData);
        }
      };
      
      updateProgress('error', `Error: ${errorMessage}`, 0);
      
      return {
        success: false,
        error: errorMessage,
        timing: {
          totalTime: Date.now() - startTime,
          steps: 'Failed during enhanced scraping'
        }
      };
    }
  }

  /**
   * Enhanced search that uses existing login session
   */
  private async performEnhancedSearch(query: string, updateProgress: (step: string, message: string, progress: number) => void): Promise<any> {
    try {
      updateProgress('search', 'Navigating to LinkedIn People search...', 50);
      
      // Navigate to LinkedIn search with more reliable URL
      const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}&origin=GLOBAL_SEARCH_HEADER`;
      await this.browser!.loadURL(searchUrl);
      
      // Wait for page to load
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      updateProgress('search', 'Extracting profile information...', 70);
      
      // Enhanced profile extraction with multiple selectors
      const profileData = await this.browser!.webContents.executeJavaScript(`
        (() => {
          try {
            // Wait a bit more for dynamic content
            return new Promise((resolve) => {
              setTimeout(() => {
                // Try multiple selectors for different LinkedIn layouts
                const selectors = [
                  '.entity-result__title-text a',
                  '.search-result__result-link',
                  '.reusable-search__result-container .entity-result__title-text a',
                  '.search-entity-result-universal-template__title a'
                ];
                
                let firstResult = null;
                for (const selector of selectors) {
                  firstResult = document.querySelector(selector);
                  if (firstResult) break;
                }
                
                if (firstResult) {
                  const name = firstResult.textContent?.trim() || '';
                  const profileUrl = firstResult.href || '';
                  
                  // Try to get headline with multiple selectors
                  const headlineSelectors = [
                    '.entity-result__primary-subtitle',
                    '.entity-result__subtitle',
                    '.search-result__snippets',
                    '.subline-level-1'
                  ];
                  
                  let headline = '';
                  for (const selector of headlineSelectors) {
                    const headlineEl = document.querySelector(selector);
                    if (headlineEl && headlineEl.textContent) {
                      headline = headlineEl.textContent.trim();
                      break;
                    }
                  }
                  
                  // Try to get company info
                  const companySelectors = [
                    '.entity-result__secondary-subtitle',
                    '.entity-result__summary'
                  ];
                  
                  let company = '';
                  for (const selector of companySelectors) {
                    const companyEl = document.querySelector(selector);
                    if (companyEl && companyEl.textContent && !companyEl.textContent.toLowerCase().includes('connection')) {
                      company = companyEl.textContent.trim();
                      break;
                    }
                  }
                  
                  // Try to get profile image
                  const imgSelectors = [
                    '.entity-result__image img',
                    '.search-result__image img'
                  ];
                  
                  let profileImageUrl = '';
                  for (const selector of imgSelectors) {
                    const imgEl = document.querySelector(selector);
                    if (imgEl && imgEl.src) {
                      profileImageUrl = imgEl.src;
                      break;
                    }
                  }
                  
                  const result = {
                    name,
                    profileUrl,
                    headline,
                    company,
                    profileImageUrl,
                    source: 'enhanced_search',
                    extractedAt: new Date().toISOString()
                  };
                  
                  logger.debug('Enhanced search result found', { result });
                  resolve(result);
                } else {
                  logger.debug('No profile results found with any selector');
                  resolve(null);
                }
              }, 2000);
            });
          } catch (e) {
            logger.error('Error in enhanced profile extraction', { error: e instanceof Error ? e.message : String(e) });
            return null;
          }
        })()
      `);
      
      if (profileData) {
        logger.info(`Enhanced search found profile: ${profileData.name}`);
        return profileData;
      } else {
        throw new Error('No profile found in enhanced search');
      }
      
    } catch (error) {
      logger.error(`Enhanced search failed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Fallback regular search when debug fails
   */
  private async performRegularSearch(query: string): Promise<any> {
    try {
      // Navigate to LinkedIn search
      await this.browser!.loadURL(`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`);
      
      // Wait for search results
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Extract basic profile information
      const profileData = await this.browser!.webContents.executeJavaScript(`
        (() => {
          try {
            const firstResult = document.querySelector('.search-result__info .search-result__result-link');
            if (firstResult) {
              const name = firstResult.textContent?.trim() || '';
              const profileUrl = firstResult.href || '';
              const headline = document.querySelector('.search-result__info .subline-level-1')?.textContent?.trim() || '';
              
              return {
                name,
                profileUrl,
                headline,
                source: 'regular_search'
              };
            }
            return null;
          } catch (e) {
            logger.error('Error extracting profile data', { error: e instanceof Error ? e.message : String(e) });
            return null;
          }
        })()
      `);
      
      return profileData;
    } catch (error) {
      logger.error(`Regular search failed: ${(error as Error).message}`);
      return null;
    }
  }

  /**
   * Get debug session controls for external use
   */
  getDebugControls(): DebugControls | null {
    if (!this.activeDebugSession) return null;
    
    return {
      pause: () => {
        // Pause functionality would be implemented in debug service
      },
      resume: () => {
        // Resume functionality would be implemented in debug service  
      },
      step: () => {
        // Step functionality would be implemented in debug service
      },
      screenshot: async () => {
        if (this.activeDebugSession) {
          const sessionInfo = this.debugService.getSessionInfo(this.activeDebugSession);
          return sessionInfo ? await sessionInfo.browser.webContents.capturePage().then(img => img.toDataURL()) : '';
        }
        return '';
      },
      inspectElement: async (selector: string) => {
        // Element inspection would be implemented in debug service
        return null;
      },
      selectProfile: async (candidates: ProfileCandidate[]) => {
        if (this.activeDebugSession) {
          return await this.debugService.searchProfilesWithManualSelection(
            this.activeDebugSession,
            '',
            { maxCandidates: candidates.length }
          );
        }
        return null;
      },
      getNavigationHistory: () => [],
      getAllFindings: () => []
    };
  }

  /**
   * Setup browser with debug capabilities
   */
  private async setupBrowser(visible: boolean, debugCallback?: DebugCallback): Promise<void> {
    if (this.browser) {
      this.browser.close();
      this.browser = null;
    }

    this.browser = new BrowserWindow({
      width: 1200,
      height: 800,
      show: visible,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'persist:linkedin'
      }
    });

    // Setup debug monitoring
    if (debugCallback) {
      // Monitor network requests
      this.browser.webContents.session.webRequest.onBeforeRequest((details) => {
        this.debugInfo.networkRequests?.push(details.url);
        if (this.debugInfo.networkRequests && this.debugInfo.networkRequests.length > 50) {
          this.debugInfo.networkRequests = this.debugInfo.networkRequests.slice(-25); // Keep last 25
        }
        debugCallback(this.debugInfo);
      });

      // Monitor navigation
      this.browser.webContents.on('did-navigate', (event, url) => {
        this.debugInfo.url = url;
        debugCallback(this.debugInfo);
      });

      // Monitor console logs
      this.browser.webContents.on('console-message', (event, level, message) => {
        if (level >= 2) { // Warning or error
          this.debugInfo.errors?.push(`Console ${level === 2 ? 'warning' : 'error'}: ${message}`);
          debugCallback(this.debugInfo);
        }
      });
    }

    // Load cookies if available
    await this.loadCookies();
  }

  /**
   * Login with progress reporting and 2FA support
   */
  private async loginWithProgress(
    progressCallback?: ProgressCallback, 
    debugCallback?: DebugCallback
  ): Promise<boolean> {
    if (!this.browser) return false;

    try {
      // Public scraping mode - no credentials required
      logger.info('Using public scraping mode');

      this.reportProgress(progressCallback, {
        step: 'login',
        message: 'Navigating to LinkedIn login page...',
        progress: 25,
        timestamp: Date.now()
      });

      await this.browser.loadURL('https://www.linkedin.com/login');
      await this.delay(3000);

      // Capture screenshot for debug
      if (debugCallback) {
        try {
          const screenshot = await this.browser.webContents.capturePage();
          this.debugInfo.screenshot = screenshot.toDataURL();
          debugCallback(this.debugInfo);
        } catch (err) {
          logger.debug('Failed to capture screenshot:', { error: err instanceof Error ? err.message : String(err) });
        }
      }

      // Check if already logged in
      const currentUrl = this.browser.webContents.getURL();
      if (currentUrl.includes('feed') || currentUrl.includes('mynetwork')) {
        this.isLoggedIn = true;
        return true;
      }

      this.reportProgress(progressCallback, {
        step: 'login',
        message: 'Filling login credentials...',
        progress: 30,
        timestamp: Date.now()
      });

      // Fill login form with human-like behavior
      const loginResult = await this.browser.webContents.executeJavaScript(`
        (async () => {
          try {
            // Human-like typing simulation
            const typeText = async (element, text) => {
              if (!element) return false;
              element.focus();
              element.value = '';
              
              for (const char of text) {
                element.value += char;
                element.dispatchEvent(new Event('input', { bubbles: true }));
                await new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 100));
              }
              return true;
            };
            
            // Public scraping mode - manual login required
            logger.info('Public scraping mode - manual credential entry required');
            const useDifferentEmailLink = document.querySelector('a[href*="different-email"]') || 
                                         document.querySelector('button[data-action="different-email"]') ||
                                         document.querySelector('a[data-test-id="sign-in-form__email-change"]') ||
                                         document.querySelector('a:contains("Use a different email")');
            
            if (useDifferentEmailLink) {
              logger.debug('Found "use different email" link, clicking it');
              useDifferentEmailLink.click();
              await new Promise(resolve => setTimeout(resolve, 2000)); // Wait for form to reload
            }
            
            // Wait for form elements
            let emailField = null;
            let passwordField = null;
            let attempts = 0;
            
            while ((!emailField || !passwordField) && attempts < 10) {
              emailField = document.getElementById('username') || document.querySelector('input[name="session[username]"]') || document.querySelector('input[type="email"]');
              passwordField = document.getElementById('password') || document.querySelector('input[name="session[password]"]') || document.querySelector('input[type="password"]');
              
              if (!emailField || !passwordField) {
                await new Promise(resolve => setTimeout(resolve, 500));
                attempts++;
              }
            }
            
            if (!emailField || !passwordField) {
              throw new Error('Could not find login form fields');
            }
            
            // Check if email field has wrong pre-filled value and clear it
            if (emailField.value && emailField.value !== targetEmail) {
              logger.debug('Clearing pre-filled email', { email: emailField.value });
              emailField.value = '';
              emailField.dispatchEvent(new Event('input', { bubbles: true }));
              await new Promise(resolve => setTimeout(resolve, 500));
            }
            
            // Fill the form
            const emailSuccess = await typeText(emailField, targetEmail);
            if (!emailSuccess) throw new Error('Failed to fill email field');
            
            await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));
            
            logger.info('Public scraping mode - manual password entry required');
            if (!passwordSuccess) throw new Error('Failed to fill password field');
            
            await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
            
            // Find and click submit button
            const submitButton = document.querySelector('button[type="submit"]') || 
                                 document.querySelector('button[data-id="sign-in-form__submit-btn"]') ||
                                 document.querySelector('.sign-in-form__submit-button');
                                 
            if (!submitButton) {
              throw new Error('Could not find submit button');
            }
            
            submitButton.click();
            return { success: true, message: 'Form submitted successfully' };
            
          } catch (error) {
            return { success: false, error: error.message };
          }
        })();
      `);

      if (!loginResult.success) {
        throw new Error(loginResult.error || 'Failed to fill login form');
      }

      this.reportProgress(progressCallback, {
        step: 'login',
        message: 'Submitting login form...',
        progress: 35,
        timestamp: Date.now()
      });

      // Wait for initial response
      await this.delay(5000);

      // Check for 2FA challenge first
      const requires2FA = await this.check2FAChallenge();
      
      if (requires2FA) {
        this.reportProgress(progressCallback, {
          step: 'login',
          message: 'Two-Factor Authentication detected...',
          progress: 40,
          detail: 'LinkedIn requires additional verification',
          timestamp: Date.now()
        });

        // Make browser visible for 2FA interaction
        if (this.browser && !this.browser.isVisible()) {
          this.browser.show();
          this.browser.focus();
        }

        // Handle 2FA flow
        const twoFASuccess = await this.handle2FAFlow(progressCallback, debugCallback);
        
        if (!twoFASuccess) {
          throw new Error('Two-Factor Authentication failed or was cancelled');
        }
      }

      // Check final login success
      const newUrl = this.browser.webContents.getURL();
      this.isLoggedIn = newUrl.includes('feed') || 
                       newUrl.includes('mynetwork') || 
                       newUrl.includes('in/') ||
                       (!newUrl.includes('login') && !newUrl.includes('challenge'));

      if (this.isLoggedIn) {
        await this.saveCookies();
        this.reportProgress(progressCallback, {
          step: 'login',
          message: 'Login successful',
          progress: 50,
          timestamp: Date.now()
        });
      } else {
        // Capture error screenshot
        if (debugCallback) {
          try {
            const screenshot = await this.browser.webContents.capturePage();
            this.debugInfo.screenshot = screenshot.toDataURL();
            debugCallback(this.debugInfo);
          } catch (err) {
            logger.debug('Failed to capture error screenshot:', { error: err instanceof Error ? err.message : String(err) });
          }
        }
        throw new Error('Login verification failed');
      }

      return this.isLoggedIn;
    } catch (error) {
      logger.error('Login failed:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Search for profile with progress reporting
   */
  private async searchProfileWithProgress(
    query: string,
    progressCallback?: ProgressCallback,
    debugCallback?: DebugCallback
  ): Promise<string> {
    if (!this.browser) throw new Error('Browser not initialized');

    try {
      const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
      
      this.reportProgress(progressCallback, {
        step: 'search',
        message: `Navigating to search: ${query}`,
        progress: 55,
        timestamp: Date.now()
      });

      await this.browser.loadURL(searchUrl);
      await this.delay(3000);

      // Capture search page for debug
      if (debugCallback) {
        try {
          const screenshot = await this.browser.webContents.capturePage();
          this.debugInfo.screenshot = screenshot.toDataURL();
          debugCallback(this.debugInfo);
        } catch (err) {
          logger.debug('Failed to capture search screenshot:', { error: err instanceof Error ? err.message : String(err) });
        }
      }

      this.reportProgress(progressCallback, {
        step: 'search',
        message: 'Analyzing search results...',
        progress: 60,
        timestamp: Date.now()
      });

      // Simulate human-like scrolling
      await this.browser.webContents.executeJavaScript(`
        // Scroll to load search results
        window.scrollTo(0, document.body.scrollHeight / 2);
        await new Promise(resolve => setTimeout(resolve, 1000));
        window.scrollTo(0, 0);
      `);

      await this.delay(2000);

      // Extract first profile URL
      const profileUrl = await this.browser.webContents.executeJavaScript(`
        // Wait for search results
        await new Promise(resolve => {
          const checkResults = () => {
            const results = document.querySelectorAll('[data-chameleon-result-urn], a[href*="/in/"]');
            if (results.length > 0) resolve();
            else setTimeout(checkResults, 500);
          };
          checkResults();
        });
        
        // Find first profile link
        const firstResult = document.querySelector('a[href*="/in/"]:not([href*="/company/"])');
        firstResult ? firstResult.href : '';
      `);

      if (!profileUrl) {
        throw new Error('No profile found in search results');
      }

      this.reportProgress(progressCallback, {
        step: 'search',
        message: `Found profile: ${profileUrl}`,
        progress: 65,
        timestamp: Date.now()
      });

      return profileUrl;
    } catch (error) {
      logger.error('Profile search failed:', { error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  /**
   * Scrape profile with progress reporting
   */
  private async scrapeProfileWithProgress(
    profileUrl: string,
    progressCallback?: ProgressCallback,
    debugCallback?: DebugCallback
  ): Promise<ScrapedProfile> {
    if (!this.browser) throw new Error('Browser not initialized');

    try {
      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: `Loading profile: ${profileUrl}`,
        progress: 75,
        timestamp: Date.now()
      });

      await this.browser.loadURL(profileUrl);
      await this.delay(3000);

      // Capture profile page
      if (debugCallback) {
        try {
          const screenshot = await this.browser.webContents.capturePage();
          this.debugInfo.screenshot = screenshot.toDataURL();
          this.debugInfo.url = profileUrl;
          debugCallback(this.debugInfo);
        } catch (err) {
          logger.debug('Failed to capture profile screenshot:', { error: err instanceof Error ? err.message : String(err) });
        }
      }

      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: 'Scrolling to load profile content...',
        progress: 80,
        timestamp: Date.now()
      });

      // Simulate human browsing behavior
      await this.browser.webContents.executeJavaScript(`
        // Human-like scrolling to load content
        const scrollHeight = document.body.scrollHeight;
        let currentScroll = 0;
        
        while (currentScroll < scrollHeight - window.innerHeight) {
          const scrollStep = 200 + Math.random() * 300;
          currentScroll += scrollStep;
          window.scrollTo(0, currentScroll);
          await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));
        }
        
        // Scroll back to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await new Promise(resolve => setTimeout(resolve, 1000));
      `);

      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: 'Extracting profile data...',
        progress: 90,
        timestamp: Date.now()
      });

      // Extract comprehensive profile data
      const profileData = await this.browser.webContents.executeJavaScript(`
        // Helper functions
        const safeText = (selector) => {
          const element = document.querySelector(selector);
          return element ? element.textContent.trim() : '';
        };
        
        // Extract basic information
        const nameElement = document.querySelector('.text-heading-xlarge, h1, .pv-text-details__left-panel h1');
        const fullName = nameElement ? nameElement.textContent.trim() : '';
        const nameParts = fullName.split(' ');
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';
        
        // Extract headline
        const headline = safeText('.text-body-medium.break-words, .pv-text-details__left-panel .text-body-medium, .text-body-medium');
        
        // Extract location
        const location = safeText('.text-body-small.inline.t-black--light.break-words, .pv-text-details__left-panel .t-16.t-black.t-normal');
        
        // Extract current experience
        let currentTitle = '';
        let currentCompany = '';
        
        // Multiple selectors for experience section
        const experienceSelectors = [
          '#experience',
          '[data-section="experience"]',
          '.pv-profile-section.experience-section',
          '.experience'
        ];
        
        let experienceSection = null;
        for (const selector of experienceSelectors) {
          experienceSection = document.querySelector(selector);
          if (experienceSection) break;
        }
        
        if (experienceSection) {
          // Try to find the experience section parent
          const experienceContainer = experienceSection.closest('section') || 
                                      experienceSection.parentElement?.closest('.pv-profile-section') ||
                                      experienceSection;
          
          if (experienceContainer) {
            // Look for first experience entry
            const titleSelectors = [
              '.mr1.t-bold span[aria-hidden="true"]',
              '.pv-entity__summary-info .t-16.t-black.t-bold',
              '.pvs-entity__caption-wrapper .mr1.t-bold span',
              'h3 span[aria-hidden="true"]'
            ];
            
            for (const selector of titleSelectors) {
              const titleElement = experienceContainer.querySelector(selector);
              if (titleElement && titleElement.textContent.trim()) {
                currentTitle = titleElement.textContent.trim();
                break;
              }
            }
            
            const companySelectors = [
              '.t-14.t-normal span[aria-hidden="true"]',
              '.pv-entity__secondary-title',
              '.pvs-entity__caption-wrapper .t-14 span[aria-hidden="true"]'
            ];
            
            for (const selector of companySelectors) {
              const companyElement = experienceContainer.querySelector(selector);
              if (companyElement && companyElement.textContent.trim()) {
                currentCompany = companyElement.textContent.trim();
                break;
              }
            }
          }
        }
        
        // Return structured data
        ({
          firstName,
          lastName,
          headline: headline || currentTitle,
          title: currentTitle || headline,
          company: { name: currentCompany },
          location: { name: location },
          profileUrl: window.location.href,
          industry: '', // Would need additional extraction
          email: '', // Not typically visible
          phone: '' // Not typically visible
        });
      `);

      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: 'Profile data extracted successfully',
        progress: 95,
        timestamp: Date.now()
      });

      return profileData as ScrapedProfile;
    } catch (error) {
      logger.error('Profile scraping failed:', { error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  /**
   * Check if LinkedIn is requesting 2FA/security challenge
   */
  private async check2FAChallenge(): Promise<boolean> {
    if (!this.browser) return false;

    try {
      const challengeInfo = await this.browser.webContents.executeJavaScript(`
        // Check for various 2FA and security challenge indicators
        const indicators = [
          // 2FA specific selectors
          'input[name="pin"]',
          'input[name="challengeId"]', 
          'input[name="verification-code"]',
          'input[name="verificationPin"]',
          'input[id*="verification"]',
          'input[id*="challenge"]',
          'input[data-test-id*="verification"]',
          
          // Form containers
          '.challenge-form',
          '.two-step-verification',
          '.security-challenge-form',
          '[data-testid="two-factor"]',
          '[data-testid="challenge-form"]',
          '.cp-challenge-form',
          '.challenge-step-up-form',
          
          // LinkedIn specific challenge forms
          'form[action*="challenge"]',
          'form[action*="verification"]',
          'form[data-challenge-type]',
          
          // Text indicators
          '*[text()*="verification code"]',
          '*[text()*="security code"]',
          '*[text()*="authenticator"]',
          '*[text()*="two-factor"]',
          '*[text()*="enter the code"]'
        ];
        
        const hasFormElements = indicators.some(selector => {
          try {
            return document.querySelector(selector) !== null;
          } catch (e) {
            return false;
          }
        });
        
        // Check for challenge text content
        const bodyText = document.body.textContent || '';
        const challengeTexts = [
          'enter the verification code',
          'enter your verification code',
          'enter the code from your authenticator',
          'two-factor authentication',
          'security code',
          'verification pin',
          'text message code',
          'mobile authentication',
          'please enter the pin'
        ];
        
        const hasTextIndicators = challengeTexts.some(text => 
          bodyText.toLowerCase().includes(text.toLowerCase())
        );
        
        // Check current URL for challenge indicators
        const currentUrl = window.location.href;
        const urlIndicators = [
          'challenge',
          'verification',
          'two-step',
          'security-challenge',
          'pin-challenge'
        ];
        
        const hasUrlIndicators = urlIndicators.some(indicator => 
          currentUrl.includes(indicator)
        );
        
        return {
          hasFormElements,
          hasTextIndicators, 
          hasUrlIndicators,
          detected: hasFormElements || hasTextIndicators || hasUrlIndicators,
          url: currentUrl,
          challengeType: (() => {
            if (bodyText.includes('authenticator') || bodyText.includes('app')) return 'authenticator';
            if (bodyText.includes('text message') || bodyText.includes('SMS')) return 'sms';
            if (bodyText.includes('email')) return 'email';
            if (bodyText.includes('pin') || bodyText.includes('PIN')) return 'pin';
            return 'unknown';
          })()
        };
      `);

      if (challengeInfo.detected) {
        logger.info('2FA Challenge detected:', {
          type: challengeInfo.challengeType,
          url: challengeInfo.url,
          hasForm: challengeInfo.hasFormElements,
          hasText: challengeInfo.hasTextIndicators
        });
        
        // Store challenge info for debugging
        this.debugInfo.twoFactorInfo = challengeInfo;
      }

      return challengeInfo.detected;
    } catch (error) {
      logger.error('Error checking for 2FA challenge:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Handle comprehensive 2FA authentication flow
   */
  private async handle2FAFlow(
    progressCallback?: ProgressCallback,
    debugCallback?: DebugCallback
  ): Promise<boolean> {
    if (!this.browser) return false;

    const maxWaitTime = 300000; // 5 minutes timeout
    const checkInterval = 3000; // Check every 3 seconds
    let elapsedTime = 0;
    let lastProgressUpdate = 0;

    try {
      // First, analyze what type of 2FA challenge we're dealing with
      const challengeAnalysis = await this.analyze2FAChallenge();
      
      this.reportProgress(progressCallback, {
        step: '2fa',
        message: `Two-Factor Authentication required (${challengeAnalysis.type})`,
        progress: 42,
        detail: challengeAnalysis.instructions,
        timestamp: Date.now()
      });

      // Make sure browser is visible and focused
      if (this.browser) {
        this.browser.show();
        this.browser.focus();
        this.browser.moveTop();
        
        // Set a reasonable size if too small
        const bounds = this.browser.getBounds();
        if (bounds.width < 600 || bounds.height < 700) {
          this.browser.setBounds({
            ...bounds,
            width: Math.max(bounds.width, 800),
            height: Math.max(bounds.height, 900)
          });
        }
      }

      // Capture initial 2FA page for debugging
      if (debugCallback) {
        try {
          const screenshot = await this.browser.webContents.capturePage();
          this.debugInfo.screenshot = screenshot.toDataURL();
          this.debugInfo.twoFactorChallenge = challengeAnalysis;
          debugCallback(this.debugInfo);
        } catch (err) {
          logger.debug('Failed to capture 2FA screenshot:', { error: err instanceof Error ? err.message : String(err) });
        }
      }

      // Main 2FA waiting loop
      while (elapsedTime < maxWaitTime) {
        // Check if 2FA has been completed
        const currentUrl = this.browser.webContents.getURL();
        
        // Success indicators - user has moved past 2FA
        const successIndicators = [
          'feed',
          'mynetwork', 
          'in/',
          'messaging',
          'notifications'
        ];
        
        const hasSuccessIndicator = successIndicators.some(indicator => 
          currentUrl.includes(indicator)
        );
        
        if (hasSuccessIndicator) {
          this.reportProgress(progressCallback, {
            step: '2fa',
            message: 'Two-Factor Authentication completed successfully!',
            progress: 48,
            timestamp: Date.now()
          });
          
          // Wait a bit more to ensure page is fully loaded
          await this.delay(2000);
          return true;
        }

        // Check if still on a challenge page
        const stillOnChallenge = await this.check2FAChallenge();
        
        // If no longer on challenge page but also not on success page, check again
        if (!stillOnChallenge && !hasSuccessIndicator) {
          await this.delay(2000);
          const recheckUrl = this.browser.webContents.getURL();
          
          if (successIndicators.some(indicator => recheckUrl.includes(indicator))) {
            return true;
          }
          
          // Might be on an intermediate page, wait a bit more
          if (!recheckUrl.includes('login') && !recheckUrl.includes('challenge')) {
            await this.delay(3000);
            const finalCheckUrl = this.browser.webContents.getURL();
            if (successIndicators.some(indicator => finalCheckUrl.includes(indicator))) {
              return true;
            }
          }
        }

        // Check for error states
        const hasError = await this.browser.webContents.executeJavaScript(`
          const errorTexts = [
            'incorrect code',
            'invalid code', 
            'code expired',
            'try again',
            'verification failed'
          ];
          
          const bodyText = document.body.textContent.toLowerCase();
          return errorTexts.some(error => bodyText.includes(error));
        `);

        if (hasError) {
          this.reportProgress(progressCallback, {
            step: '2fa',
            message: 'Verification code error detected. Please try again.',
            progress: 42,
            detail: 'Please enter the correct verification code',
            timestamp: Date.now()
          });
        }

        // Update progress periodically
        const now = Date.now();
        if (now - lastProgressUpdate > 10000) { // Every 10 seconds
          const remainingTime = Math.floor((maxWaitTime - elapsedTime) / 1000);
          const progressPercent = 42 + (elapsedTime / maxWaitTime) * 6; // 42-48%
          
          this.reportProgress(progressCallback, {
            step: '2fa',
            message: `Waiting for two-factor authentication... (${remainingTime}s remaining)`,
            progress: progressPercent,
            detail: challengeAnalysis.instructions,
            timestamp: Date.now()
          });
          
          lastProgressUpdate = now;
        }

        await this.delay(checkInterval);
        elapsedTime += checkInterval;
      }

      // Timeout reached
      this.reportProgress(progressCallback, {
        step: 'error',
        message: 'Two-Factor Authentication timed out',
        progress: 0,
        detail: 'Please try logging in again',
        timestamp: Date.now()
      });

      return false;
    } catch (error) {
      logger.error('2FA flow encountered an error:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Analyze the type of 2FA challenge and provide user instructions
   */
  private async analyze2FAChallenge(): Promise<{
    type: string;
    instructions: string;
    inputSelector?: string;
  }> {
    if (!this.browser) {
      return {
        type: 'error',
        instructions: 'Browser not available for 2FA analysis'
      };
    }

    try {
      const challengeData = await this.browser.webContents.executeJavaScript(`
        const bodyText = document.body.textContent || '';
        const bodyTextLower = bodyText.toLowerCase();
        
        // Find the input field for the verification code
        const possibleInputs = [
          'input[name="pin"]',
          'input[name="challengeId"]',
          'input[name="verification-code"]', 
          'input[name="verificationPin"]',
          'input[id*="verification"]',
          'input[id*="challenge"]',
          'input[type="text"][maxlength="6"]',
          'input[type="text"][pattern*="[0-9]"]'
        ];
        
        let inputSelector = null;
        for (const selector of possibleInputs) {
          if (document.querySelector(selector)) {
            inputSelector = selector;
            break;
          }
        }
        
        // Determine challenge type based on content
        let challengeType = 'unknown';
        let instructions = 'Please complete the verification in the browser window';
        
        if (bodyTextLower.includes('authenticator') || bodyTextLower.includes('authentication app')) {
          challengeType = 'authenticator';
          instructions = 'Enter the 6-digit code from your authenticator app (Google Authenticator, Authy, etc.)';
        } else if (bodyTextLower.includes('text message') || bodyTextLower.includes('sms')) {
          challengeType = 'sms';
          instructions = 'Enter the verification code sent to your mobile phone via SMS';
        } else if (bodyTextLower.includes('email')) {
          challengeType = 'email';
          instructions = 'Check your email and enter the verification code';
        } else if (bodyTextLower.includes('pin') || bodyTextLower.includes('security code')) {
          challengeType = 'pin';
          instructions = 'Enter your security PIN or verification code';
        } else if (bodyTextLower.includes('verification code') || bodyTextLower.includes('enter the code')) {
          challengeType = 'code';
          instructions = 'Enter the verification code as requested';
        }
        
        return {
          type: challengeType,
          instructions,
          inputSelector,
          pageContent: bodyText.substring(0, 500) // First 500 chars for debugging
        };
      `);

      return challengeData;
    } catch (error) {
      logger.error('Failed to analyze 2FA challenge:', { error: error instanceof Error ? error.message : String(error) });
      return {
        type: 'error',
        instructions: 'Error analyzing page for 2FA challenge'
      };
    }
  }

  private reportProgress(callback: ProgressCallback | undefined, progress: ScrapingProgress): void {
    if (callback) {
      try {
        callback(progress);
      } catch (error) {
        logger.warn('Progress callback failed:', { error: error instanceof Error ? error.message : String(error) });
      }
    }
    this.currentProgress = progress;
  }

  /**
   * Get current progress
   */
  getCurrentProgress(): ScrapingProgress | null {
    return this.currentProgress;
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ... (include other existing methods from your current service)
  
  private async saveCookies(): Promise<void> {
    try {
      const ses = session.defaultSession;
      const cookies = await ses.cookies.get({});
      const cookiesPath = this.getCacheDir() ? this.cookiesPath : '';
      if (cookiesPath) {
        fs.writeFileSync(cookiesPath, JSON.stringify(cookies));
      }
    } catch (error) {
      logger.error('Error saving LinkedIn cookies:', error instanceof Error ? error : { error: String(error) });
    }
  }
  
  private async loadCookies(): Promise<void> {
    try {
      const cookiesPath = this.getCacheDir() ? this.cookiesPath : '';
      if (cookiesPath && fs.existsSync(cookiesPath)) {
        const cookiesData = fs.readFileSync(cookiesPath, 'utf8');
        const cookies = JSON.parse(cookiesData);
        const ses = session.defaultSession;
        
        for (const cookie of cookies) {
          await ses.cookies.set(cookie);
        }
      }
    } catch (error) {
      logger.error('Error loading LinkedIn cookies:', error instanceof Error ? error : { error: String(error) });
    }
  }

  // Existing methods compatibility
  async setCredentials(email: string, password: string): Promise<boolean> {
    throw new Error('Credential-based scraping is not supported. This service only supports public LinkedIn scraping.');
  }

  async getCredentials() {
    return null;
  }

  async initialize(): Promise<boolean> {
    if (this.isInitialized) return true;

    try {
      // Public scraping mode - no credentials required
      logger.info('Initializing public LinkedIn scraper service');
      
      await this.setupBrowser(false); // Start hidden
      
      this.isInitialized = true;
      logger.info('Enhanced LinkedIn scraper initialized.');
      return true;

    } catch (error) {
      logger.error('Failed to initialize enhanced scraper:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Check if we're actually logged in to LinkedIn
   */
  private async checkLoginStatus(): Promise<void> {
    try {
      if (!this.browser) {
        this.isLoggedIn = false;
        return;
      }

      // Navigate to LinkedIn home to check login status
      await this.browser.loadURL('https://www.linkedin.com/feed/');
      
      // Wait for page to load
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Check if we're on a login page or if we see the feed
      const isLoggedIn = await this.browser.webContents.executeJavaScript(`
        (() => {
          try {
            // Check for login indicators
            const url = window.location.href;
            const hasLoginForm = document.querySelector('form[data-id="sign-in-form"]') !== null;
            const hasSignInButton = document.querySelector('a[data-link-to="sign-in-page"]') !== null;
            const hasFeedContent = document.querySelector('.feed-container, .scaffold-layout__main') !== null;
            const hasLinkedInHeader = document.querySelector('.global-nav') !== null;
            
            // If we're on the feed page or have LinkedIn header, and no login forms, we're logged in
            const loggedIn = (url.includes('/feed/') || hasLinkedInHeader || hasFeedContent) && !hasLoginForm && !hasSignInButton;
            
            logger.debug('Login status check', {
              url,
              hasLoginForm,
              hasSignInButton, 
              hasFeedContent,
              hasLinkedInHeader,
              loggedIn
            });
            
            return loggedIn;
          } catch (e) {
            logger.error('Error checking login status', { error: e instanceof Error ? e.message : String(e) });
            return false;
          }
        })()
      `);
      
      this.isLoggedIn = !!isLoggedIn;
      logger.info(`LinkedIn login status: ${this.isLoggedIn ? 'logged in' : 'not logged in'}`);
      
    } catch (error) {
      logger.error('Failed to check login status:', { error: error instanceof Error ? error.message : String(error) });
      this.isLoggedIn = false;
    } finally {
      await this.saveCookies();
    }
  }

  async login(): Promise<boolean> {
    const success = await this.loginWithProgress();
    if (success) {
      this.isLoggedIn = true;
      await this.saveCookies();
    }
    return success;
  }

  async scrapeProfile(query: string): Promise<Record<string, any>> {
    return await this.scrapeProfileEnhanced(query);
  }

  async logout(): Promise<void> {
    if (!this.browser) return;

    try {
      await this.browser.loadURL('https://www.linkedin.com/logout/');
      await this.delay(2000);
      const cookiesPath = this.getCacheDir() ? this.cookiesPath : '';
      if (cookiesPath && fs.existsSync(cookiesPath)) {
        fs.unlinkSync(cookiesPath);
      }
      this.isLoggedIn = false;
    } catch (error) {
      logger.warn('Error during logout:', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  async shutdown(): Promise<void> {
    if (this.browser) {
      try {
        await this.saveCookies();
        this.browser.close();
      } catch (error) {
        logger.warn('Error closing browser during shutdown:', { error: error instanceof Error ? error.message : String(error) });
      } finally {
        this.browser = null;
      }
    }
    this.isInitialized = false;
  }

  /**
   * Test browser visibility - opens a simple test window to verify browsers are appearing
   */
  async testBrowserVisibility(): Promise<boolean> {
    try {
      logger.info('Testing browser window visibility...');
      
      if (!this.browser) {
        await this.initialize();
      }
      
      if (!this.browser) {
        logger.error('Browser not available for visibility test');
        return false;
      }

      // Configure browser for maximum visibility
      this.browser.setAlwaysOnTop(true);
      this.browser.setMinimizable(false);
      this.browser.show();
      this.browser.focus();
      this.browser.moveTop();
      
      // Wait a bit to ensure window is visible
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Load a test page
      await this.browser.loadURL('https://www.linkedin.com');
      
      logger.info('Browser visibility test completed - window should be visible');
      return true;
    } catch (error) {
      logger.error('Failed to test browser visibility:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  public isInitialized: boolean = false;

  /**
   * Scrape company information (placeholder implementation)
   */
  async scrapeCompany(companyUrl: string): Promise<any> {
    // Placeholder implementation
    try {
      logger.info(`Scraping company: ${companyUrl}`);
      return { success: true, data: { name: 'Placeholder Company' } };
    } catch (error) {
      logger.error('Failed to scrape company:', { error: error instanceof Error ? error.message : String(error) });
      return { success: false, error: 'Failed to scrape company' };
    }
  }
}
