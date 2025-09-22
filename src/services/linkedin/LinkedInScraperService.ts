/**
 * LinkedIn Scraper Service - Refactored with Modular Architecture
 *
 * Main orchestrator service that delegates to specialized modules
 * while maintaining backward compatibility
 */

import { app } from 'electron';
import path from 'path';
import { logger } from '../../utils/logger';
import {
  LinkedInScraperService as LinkedInScraperServiceType,
  DatabaseService,
  ServiceResult,
} from '../../types/services';
import SettingsService from '../SettingsService';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';

// Import decomposed modules
import {
  LinkedInAuthManager,
  LinkedInProfileParser,
  LinkedInRateLimiter,
  LinkedInBrowserManager,
  LinkedInCacheManager,
  ScrapedProfile,
  LinkedInCredentials,
  ScrapingOptions,
  CompanyInfo,
  LinkedInError,
  LinkedInErrorType
} from './modules';

/**
 * Service for scraping LinkedIn profiles using modular architecture
 */
export default class LinkedInScraperService implements LinkedInScraperServiceType {
  private settingsService: SettingsService;
  private authManager: LinkedInAuthManager;
  private profileParser: LinkedInProfileParser;
  private rateLimiter: LinkedInRateLimiter;
  private browserManager: LinkedInBrowserManager;
  private cacheManager: LinkedInCacheManager;
  private cacheDir: string;
  public isInitialized: boolean = false;
  private _initialized: boolean = false;

  // Backward compatibility properties
  private isLoggedIn: boolean = false;

  constructor(settingsService: SettingsService, _db: DatabaseService) {
    this.settingsService = settingsService;

    // Initialize cache directory lazily to avoid calling app.getPath before app is ready
    this.cacheDir = '';

    // These will be initialized in initialize()
    this.authManager = null as any;
    this.profileParser = null as any;
    this.rateLimiter = null as any;
    this.browserManager = null as any;
    this.cacheManager = null as any;
  }

  /**
   * Get the cache directory path, initializing it if needed
   */
  private getCacheDir(): string {
    if (!this.cacheDir) {
      this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    }
    return this.cacheDir;
  }

  /**
   * Initialize the LinkedIn scraper service with startup validation
   */
  async initialize(): Promise<ServiceResult<boolean>> {
    if (this._initialized) {
      return ServiceResultBuilder.success(this.isLoggedIn);
    }

    try {
      logger.info('[LinkedInScraper] Initializing LinkedIn scraper service');

      const cacheDir = this.getCacheDir();

      // Initialize modules
      this.authManager = new LinkedInAuthManager({
        cacheDir,
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      });

      this.profileParser = new LinkedInProfileParser({
        timeout: 30000,
        debug: false
      });

      this.rateLimiter = new LinkedInRateLimiter();

      this.browserManager = new LinkedInBrowserManager({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        partition: 'persist:linkedin'
      });

      this.cacheManager = new LinkedInCacheManager({
        cacheDir
      });

      // Initialize auth manager
      await this.authManager.initialize();

      // Update login status
      const authState = this.authManager.getAuthState();
      this.isLoggedIn = authState.isLoggedIn;

      logger.info('[LinkedInScraper] LinkedIn scraper service initialized', {
        isLoggedIn: this.isLoggedIn,
        cacheDir
      });

      this._initialized = true;
      this.isInitialized = true;

      return ServiceResultBuilder.success(this.isLoggedIn);
    } catch (error) {
      logger.error('[LinkedInScraper] Failed to initialize service:', { error: error instanceof Error ? error.message : String(error) });
      this.isInitialized = true; // Mark as initialized even on error
      return ServiceResultBuilder.fromError(
        error,
        'Failed to initialize LinkedIn scraper service'
      );
    }
  }

  /**
   * Set LinkedIn credentials with enhanced validation
   */
  async setCredentials(email: string, password: string): Promise<ServiceResult<boolean>> {
    if (!email || !password) {
      return ServiceResultBuilder.error('Email and password are required');
    }

    try {
      logger.info('[LinkedInScraper] Setting new LinkedIn credentials');

      // Attempt to login with these credentials
      const credentials: LinkedInCredentials = {
        email,
        password,
        lastValidated: new Date().toISOString()
      };

      const loginResult = await this.authManager.login(credentials);

      if (loginResult.success) {
        this.isLoggedIn = true;
        logger.info('[LinkedInScraper] Credentials set and validated successfully');
        return ServiceResultBuilder.success(true);
      } else {
        logger.warn('[LinkedInScraper] Login validation failed');
        return ServiceResultBuilder.success(false);
      }
    } catch (error) {
      logger.error('[LinkedInScraper] Error setting credentials:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(
        error,
        'Failed to set LinkedIn credentials'
      );
    }
  }

  /**
   * Log in to LinkedIn using stored credentials
   */
  async login(): Promise<ServiceResult<boolean>> {
    try {
      logger.info('[LinkedInScraper] Starting LinkedIn login process');

      const result = await this.authManager.login();

      if (result.success) {
        this.isLoggedIn = true;
      } else {
        this.isLoggedIn = false;
      }

      return result;
    } catch (error) {
      logger.error('[LinkedInScraper] Login failed:', { error: error instanceof Error ? error.message : String(error) });
      this.isLoggedIn = false;
      return ServiceResultBuilder.fromError(error, 'Failed to login to LinkedIn');
    }
  }

  /**
   * Validate current session
   */
  async validateSession(): Promise<boolean> {
    try {
      const isValid = await this.authManager.validateSession();
      this.isLoggedIn = isValid;
      return isValid;
    } catch (error) {
      logger.error('[LinkedInScraper] Session validation failed:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Scrape LinkedIn profile
   */
  async scrapeProfile(
    query: string,
    showBrowser?: boolean,
    debugCallback?: (debugInfo: any) => void
  ): Promise<ServiceResult<Record<string, any>>> {
    try {
      logger.info('[LinkedInScraper] Scraping profile', { query, showBrowser });

      // Check rate limit
      const canProceed = await this.rateLimiter.checkRateLimit('scrapeProfile');
      if (!canProceed) {
        logger.warn('[LinkedInScraper] Rate limited, waiting...');
        await this.rateLimiter.waitForRateLimit('scrapeProfile');
      }

      // Check cache if enabled
      if (true) { // Use cache by default
        const cached = await this.cacheManager.getProfile(query);
        if (cached) {
          logger.info('[LinkedInScraper] Profile found in cache');
          return ServiceResultBuilder.success(cached as Record<string, any>);
        }
      }

      // Record request
      this.rateLimiter.recordRequest('scrapeProfile');

      // Check if logged in
      if (!this.isLoggedIn) {
        logger.warn('[LinkedInScraper] Not logged in, attempting login');
        const loginResult = await this.login();
        if (!loginResult.success) {
          return ServiceResultBuilder.error('Failed to login to LinkedIn');
        }
      }

      // Get browser instance
      const browser = await this.browserManager.getBrowser({
        debug: !!debugCallback
      });

      // Setup debug toolbar if in debug mode
      if (debugCallback) {
        await this.browserManager.setupDebugToolbar(`Searching: ${query}`);
      }

      // Navigate to profile
      let profileUrl: string;

      if (query.startsWith('https://')) {
        profileUrl = query;
      } else {
        // Search for profile
        const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
        await this.browserManager.navigate(searchUrl);

        // Parse search results to find profile
        const searchResults = await this.profileParser.parseSearchResults(browser);

        if (!searchResults || searchResults.length === 0) {
          return ServiceResultBuilder.error('No profiles found matching query');
        }

        profileUrl = searchResults[0].profileUrl || '';
      }

      // Navigate to profile page
      await this.browserManager.navigate(profileUrl);

      // Apply delay to avoid detection
      await this.rateLimiter.applyDelay(1000);

      // Parse profile
      const profile = await this.profileParser.parseProfile(browser, profileUrl);

      // Cache the profile if caching enabled
      if (true) { // Cache by default
        await this.cacheManager.cacheProfile(query, profile);
      }

      // Update debug toolbar if in debug mode
      if (debugCallback) {
        const stats = this.profileParser.getStatus();
        await this.browserManager.updateDebugToolbar({
          pages: stats.profilesParsed
        });
      }

      logger.info('[LinkedInScraper] Profile scraped successfully', {
        name: `${profile.firstName} ${profile.lastName}`
      });

      return ServiceResultBuilder.success(profile as Record<string, any>);

    } catch (error) {
      logger.error('[LinkedInScraper] Failed to scrape profile:', { error: error instanceof Error ? error.message : String(error) });
      this.rateLimiter.recordRequest('scrapeProfile', false);

      if (error instanceof LinkedInError) {
        return ServiceResultBuilder.error(error.message);
      }

      return ServiceResultBuilder.fromError(error, 'Failed to scrape LinkedIn profile');
    }
  }

  /**
   * Scrape company information
   */
  async scrapeCompany(companyUrl: string): Promise<ServiceResult<CompanyInfo>> {
    try {
      logger.info('[LinkedInScraper] Scraping company', { companyUrl });

      // Check rate limit
      const canProceed = await this.rateLimiter.checkRateLimit('scrapeCompany');
      if (!canProceed) {
        await this.rateLimiter.waitForRateLimit('scrapeCompany');
      }

      // Check cache
      const cached = await this.cacheManager.getCompany(companyUrl);
      if (cached) {
        logger.info('[LinkedInScraper] Company found in cache');
        return ServiceResultBuilder.success(cached);
      }

      // Record request
      this.rateLimiter.recordRequest('scrapeCompany');

      // Get browser instance
      const browser = await this.browserManager.getBrowser();

      // Navigate to company page
      await this.browserManager.navigate(companyUrl);

      // Apply delay
      await this.rateLimiter.applyDelay(1500);

      // Parse company data
      const companyData = await browser.webContents.executeJavaScript(`
        (function() {
          const getTextContent = (selector) => {
            const element = document.querySelector(selector);
            return element ? element.textContent.trim() : '';
          };

          return {
            name: getTextContent('.org-top-card-summary__title'),
            industry: getTextContent('.org-top-card-summary__industry'),
            size: getTextContent('.org-top-card-summary__info-item:nth-child(2)'),
            headquarters: getTextContent('.org-top-card-summary__info-item:nth-child(3)'),
            type: getTextContent('.org-top-card-summary__info-item:nth-child(4)'),
            description: getTextContent('.org-top-card-summary__tagline'),
            url: window.location.href
          };
        })()
      `);

      const company: CompanyInfo = {
        ...companyData,
        website: companyData.url
      };

      // Cache the company data
      await this.cacheManager.cacheCompany(companyUrl, company);

      logger.info('[LinkedInScraper] Company scraped successfully', {
        name: company.name
      });

      return ServiceResultBuilder.success(company);

    } catch (error) {
      logger.error('[LinkedInScraper] Failed to scrape company:', { error: error instanceof Error ? error.message : String(error) });
      this.rateLimiter.recordRequest('scrapeCompany', false);
      return ServiceResultBuilder.fromError(error, 'Failed to scrape company information');
    }
  }

  /**
   * Logout and clear session
   */
  async logout(): Promise<ServiceResult<void>> {
    try {
      logger.info('[LinkedInScraper] Logging out');

      const result = await this.authManager.logout();

      if (result.success) {
        this.isLoggedIn = false;
      }

      return result;

    } catch (error) {
      logger.error('[LinkedInScraper] Logout failed:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to logout');
    }
  }

  /**
   * Shutdown service and cleanup resources
   */
  async shutdown(): Promise<void> {
    logger.info('[LinkedInScraper] Shutting down LinkedIn scraper service');

    try {
      if (this.authManager) {
        await this.authManager.cleanup();
      }

      if (this.browserManager) {
        await this.browserManager.cleanup();
      }

      if (this.cacheManager) {
        this.cacheManager.cleanup();
      }

      logger.info('[LinkedInScraper] Service shutdown completed');
    } catch (error) {
      logger.error('[LinkedInScraper] Error during shutdown:', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  /**
   * Get credentials (for backward compatibility)
   */
  async getCredentials(): Promise<ServiceResult<LinkedInCredentials | null>> {
    // Public scraping mode - no stored credentials
    logger.info('[LinkedInScraper] Public scraping mode - no credentials stored');
    return ServiceResultBuilder.success(null);
  }

  /**
   * Test browser visibility (for backward compatibility)
   */
  async testBrowserVisibility(): Promise<ServiceResult<boolean>> {
    try {
      const browser = await this.browserManager.getBrowser({ debug: true });
      const isVisible = browser.isVisible();

      logger.info('[LinkedInScraper] Browser visibility test', { isVisible });

      return ServiceResultBuilder.success(isVisible);
    } catch (error) {
      logger.error('[LinkedInScraper] Browser visibility test failed:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to test browser visibility');
    }
  }

  /**
   * Get service status for monitoring
   */
  getStatus(): {
    initialized: boolean;
    isLoggedIn: boolean;
    authStatus: any;
    browserStatus: any;
    rateLimiterStatus: any;
    parserStatus: any;
    cacheStats: any;
  } {
    return {
      initialized: this._initialized,
      isLoggedIn: this.isLoggedIn,
      authStatus: this.authManager?.getStatus(),
      browserStatus: this.browserManager?.getStatus(),
      rateLimiterStatus: this.rateLimiter?.getStatus(),
      parserStatus: this.profileParser?.getStatus(),
      cacheStats: this.cacheManager?.getCacheStats()
    };
  }

  /**
   * Clear cache
   */
  async clearCache(): Promise<ServiceResult<void>> {
    try {
      await this.cacheManager.clearAll();
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      return ServiceResultBuilder.fromError(error, 'Failed to clear cache');
    }
  }
}