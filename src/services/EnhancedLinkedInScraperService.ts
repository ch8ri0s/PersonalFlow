// src/services/EnhancedLinkedInScraperService.ts
import { app, session, BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger';
import { SettingsService } from '../types/services';
import { LinkedInCredentialsService } from './LinkedInCredentialsService';
import { Database } from 'better-sqlite3';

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
}

export interface ProgressCallback {
  (progress: ScrapingProgress): void;
}

export interface DebugCallback {
  (debugInfo: ScrapingDebugInfo): void;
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
  timeout?: number;
}

/**
 * Enhanced LinkedIn Scraper with progress tracking and debug capabilities
 */
export class EnhancedLinkedInScraperService {
  private settingsService: SettingsService;
  private credentialsService: LinkedInCredentialsService;
  private cacheDir: string;
  private cookiesPath: string;
  private isLoggedIn: boolean = false;
  private browser: BrowserWindow | null = null;
  private debugInfo: ScrapingDebugInfo = {};
  private currentProgress: ScrapingProgress | null = null;
  
  constructor(settingsService: SettingsService, db: Database) {
    this.settingsService = settingsService;
    this.credentialsService = new LinkedInCredentialsService(db);
    this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    this.cookiesPath = path.join(this.cacheDir, 'linkedin_cookies.json');
    
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  /**
   * Enhanced scraping with real-time progress and debug info
   */
  async scrapeProfileEnhanced(
    query: string, 
    options: ScrapingOptions = {}
  ): Promise<ScrapedProfile | null> {
    const {
      debug = false,
      visible = false,
      progressCallback,
      debugCallback,
      timeout = 30000
    } = options;

    try {
      this.debugInfo = {
        networkRequests: [],
        errors: []
      };

      // Step 1: Initialize
      this.reportProgress(progressCallback, {
        step: 'initialize',
        message: 'Initializing LinkedIn scraper...',
        progress: 0,
        timestamp: Date.now()
      });

      // Check credentials
      const credentials = await this.credentialsService.getCredentials();
      if (!credentials) {
        throw new Error('LinkedIn credentials not found');
      }

      // Step 2: Setup browser
      this.reportProgress(progressCallback, {
        step: 'setup',
        message: 'Setting up browser session...',
        progress: 10,
        timestamp: Date.now()
      });

      await this.setupBrowser(visible || debug, debugCallback);

      // Step 3: Login check
      this.reportProgress(progressCallback, {
        step: 'login',
        message: 'Checking login status...',
        progress: 20,
        timestamp: Date.now()
      });

      if (!this.isLoggedIn) {
        this.reportProgress(progressCallback, {
          step: 'login',
          message: 'Logging into LinkedIn...',
          progress: 30,
          detail: 'This may take a few moments',
          timestamp: Date.now()
        });

        const loginSuccess = await this.loginWithProgress(progressCallback, debugCallback);
        if (!loginSuccess) {
          throw new Error('Failed to login to LinkedIn');
        }
      }

      // Step 4: Search or navigate to profile
      let profileUrl = query;
      if (!query.includes('linkedin.com/in/')) {
        this.reportProgress(progressCallback, {
          step: 'search',
          message: `Searching for profile: ${query}`,
          progress: 50,
          timestamp: Date.now()
        });

        profileUrl = await this.searchProfileWithProgress(query, progressCallback, debugCallback);
        if (!profileUrl) {
          throw new Error('Profile not found in search results');
        }
      }

      // Step 5: Scrape profile
      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: 'Extracting profile information...',
        progress: 70,
        timestamp: Date.now()
      });

      const profile = await this.scrapeProfileWithProgress(profileUrl, progressCallback, debugCallback);

      // Step 6: Complete
      this.reportProgress(progressCallback, {
        step: 'complete',
        message: 'Scraping completed successfully',
        progress: 100,
        timestamp: Date.now()
      });

      return {
        ...profile,
        debugInfo: debug ? this.debugInfo : undefined
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.debugInfo.errors?.push(errorMessage);
      
      this.reportProgress(progressCallback, {
        step: 'error',
        message: `Error: ${errorMessage}`,
        progress: 0,
        timestamp: Date.now()
      });

      if (debugCallback) {
        debugCallback(this.debugInfo);
      }

      logger.error('Enhanced LinkedIn scraping failed:', error);
      throw error;
    } finally {
      if (this.browser && !visible && !debug) {
        this.browser.close();
        this.browser = null;
      }
    }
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
   * Login with progress reporting
   */
  private async loginWithProgress(
    progressCallback?: ProgressCallback, 
    debugCallback?: DebugCallback
  ): Promise<boolean> {
    if (!this.browser) return false;

    try {
      const credentials = await this.credentialsService.getCredentials();
      if (!credentials) return false;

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
          logger.debug('Failed to capture screenshot:', err);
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
      await this.browser.webContents.executeJavaScript(`
        // Human-like typing simulation
        const typeText = async (element, text) => {
          element.focus();
          element.value = '';
          for (const char of text) {
            element.value += char;
            element.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 100));
          }
        };
        
        const emailField = document.getElementById('username');
        const passwordField = document.getElementById('password');
        
        if (emailField && passwordField) {
          await typeText(emailField, '${credentials.email}');
          await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));
          await typeText(passwordField, '${credentials.password}');
          await new Promise(resolve => setTimeout(resolve, 1000 + Math.random() * 2000));
          
          // Click submit
          const submitButton = document.querySelector('button[type="submit"]');
          if (submitButton) {
            submitButton.click();
          }
        }
      `);

      this.reportProgress(progressCallback, {
        step: 'login',
        message: 'Submitting login form...',
        progress: 35,
        timestamp: Date.now()
      });

      // Wait for navigation
      await this.delay(5000);

      // Check login success
      const newUrl = this.browser.webContents.getURL();
      this.isLoggedIn = newUrl.includes('feed') || newUrl.includes('mynetwork') || !newUrl.includes('login');

      if (this.isLoggedIn) {
        await this.saveCookies();
        this.reportProgress(progressCallback, {
          step: 'login',
          message: 'Login successful',
          progress: 40,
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
            logger.debug('Failed to capture error screenshot:', err);
          }
        }
        throw new Error('Login verification failed');
      }

      return this.isLoggedIn;
    } catch (error) {
      logger.error('Login failed:', error);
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
          logger.debug('Failed to capture search screenshot:', err);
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
      logger.error('Profile search failed:', error);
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
          logger.debug('Failed to capture profile screenshot:', err);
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
      logger.error('Profile scraping failed:', error);
      throw error;
    }
  }

  /**
   * Report progress to callback
   */
  private reportProgress(callback: ProgressCallback | undefined, progress: ScrapingProgress): void {
    this.currentProgress = progress;
    if (callback) {
      callback(progress);
    }
    logger.info(`LinkedIn Scraper Progress: ${progress.step} - ${progress.message} (${progress.progress}%)`);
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
      fs.writeFileSync(this.cookiesPath, JSON.stringify(cookies));
    } catch (error) {
      logger.error('Error saving LinkedIn cookies:', error);
    }
  }
  
  private async loadCookies(): Promise<void> {
    try {
      if (fs.existsSync(this.cookiesPath)) {
        const cookiesData = fs.readFileSync(this.cookiesPath, 'utf8');
        const cookies = JSON.parse(cookiesData);
        const ses = session.defaultSession;
        
        for (const cookie of cookies) {
          await ses.cookies.set(cookie);
        }
      }
    } catch (error) {
      logger.error('Error loading LinkedIn cookies:', error);
    }
  }

  // Existing methods compatibility
  async setCredentials(email: string, password: string): Promise<boolean> {
    return await this.credentialsService.saveCredentials({
      email,
      password,
      lastValidated: new Date().toISOString()
    }).then(() => true).catch(() => false);
  }

  async getCredentials() {
    return await this.credentialsService.getCredentials();
  }

  async initialize(): Promise<boolean> {
    const credentials = await this.getCredentials();
    return !!credentials;
  }

  async login(): Promise<boolean> {
    return await this.loginWithProgress();
  }

  async scrapeProfile(query: string): Promise<ScrapedProfile | null> {
    return await this.scrapeProfileEnhanced(query);
  }

  async logout(): Promise<void> {
    await this.credentialsService.clearCredentials();
    if (fs.existsSync(this.cookiesPath)) {
      fs.unlinkSync(this.cookiesPath);
    }
    this.isLoggedIn = false;
  }

  async shutdown(): Promise<void> {
    if (this.browser) {
      this.browser.close();
      this.browser = null;
    }
  }
}
