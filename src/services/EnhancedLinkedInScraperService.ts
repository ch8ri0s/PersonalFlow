// src/services/EnhancedLinkedInScraperService.ts
import { app, session, BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger';
import { SettingsService } from '../types/services';
import { LinkedInCredentialsService } from './LinkedInCredentialsService';
import { LinkedInScrapingDebugService, ProfileCandidate, DebugControls } from './LinkedInScrapingDebugService';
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
  twoFactorInfo?: any;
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
  private credentialsService: LinkedInCredentialsService;
  private debugService: LinkedInScrapingDebugService;
  private cacheDir: string;
  private cookiesPath: string;
  private isLoggedIn: boolean = false;
  private browser: BrowserWindow | null = null;
  private debugInfo: ScrapingDebugInfo = {};
  private currentProgress: ScrapingProgress | null = null;
  private activeDebugSession: string | null = null;
  
  constructor(settingsService: SettingsService, db: Database) {
    this.settingsService = settingsService;
    this.credentialsService = new LinkedInCredentialsService(db);
    this.debugService = new LinkedInScrapingDebugService();
    this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    this.cookiesPath = path.join(this.cacheDir, 'linkedin_cookies.json');
    
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  /**
   * Enhanced scraping with advanced debug capabilities and manual profile selection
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
      manualSelectionCallback,
      timeout = 30000,
      confidenceThreshold = 0.8,
      autoSelectProfile = true,
      maxCandidates = 5
    } = options;

    let debugSession: { sessionId: string; controls: DebugControls } | null = null;

    try {
      this.debugInfo = {
        networkRequests: [],
        errors: [],
        profileCandidates: []
      };

      // Step 1: Initialize debug session if requested
      if (debug || visible || manualSelectionCallback) {
        this.reportProgress(progressCallback, {
          step: 'initialize',
          message: 'Starting debug session...',
          progress: 0,
          timestamp: Date.now()
        });

        debugSession = await this.debugService.startDebugSession(query, {
          visible: debug || visible,
          autoSelection: autoSelectProfile,
          confidenceThreshold,
          manualSelectionCallback
        });

        this.activeDebugSession = debugSession.sessionId;
        
        this.reportProgress(progressCallback, {
          step: 'initialize',
          message: 'Debug session active - browser visible for monitoring',
          progress: 5,
          detail: `Session ID: ${debugSession.sessionId}`,
          timestamp: Date.now()
        });
      }

      // Step 2: Check credentials
      this.reportProgress(progressCallback, {
        step: 'initialize',
        message: 'Checking LinkedIn credentials...',
        progress: 10,
        timestamp: Date.now()
      });

      const credentials = await this.credentialsService.getCredentials();
      if (!credentials) {
        throw new Error('LinkedIn credentials not found');
      }

      // Step 3: Setup browser (use debug session browser if available)
      this.reportProgress(progressCallback, {
        step: 'setup',
        message: 'Setting up browser session...',
        progress: 15,
        timestamp: Date.now()
      });

      if (!debugSession) {
        await this.setupBrowser(visible || debug, debugCallback);
      } else {
        // Use the debug session's browser
        const sessionInfo = this.debugService.getSessionInfo(debugSession.sessionId);
        if (sessionInfo) {
          this.browser = sessionInfo.browser;
        }
      }

      // Step 4: Login check with 2FA support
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
          progress: 25,
          detail: 'This may require 2FA verification',
          timestamp: Date.now()
        });

        const loginSuccess = await this.loginWithProgress(progressCallback, debugCallback);
        if (!loginSuccess) {
          throw new Error('Failed to login to LinkedIn');
        }
      }

      // Step 5: Enhanced profile search with manual selection
      let profileUrl = query;
      let selectedProfile: ProfileCandidate | null = null;

      if (!query.includes('linkedin.com/in/')) {
        this.reportProgress(progressCallback, {
          step: 'search',
          message: `Searching for profiles: ${query}`,
          progress: 40,
          timestamp: Date.now()
        });

        if (debugSession) {
          // Use debug service for enhanced search with manual selection
          selectedProfile = await this.debugService.searchProfilesWithManualSelection(
            debugSession.sessionId,
            query,
            {
              confidenceThreshold,
              maxCandidates,
              autoSelect: autoSelectProfile
            }
          );

          if (!selectedProfile) {
            throw new Error('No profile selected or found in search results');
          }

          profileUrl = selectedProfile.profileUrl;
          
          // Store candidate info in debug data
          this.debugInfo.profileCandidates = [selectedProfile];
          this.debugInfo.selectedProfile = selectedProfile;

          this.reportProgress(progressCallback, {
            step: 'search',
            message: `Selected profile: ${selectedProfile.name}`,
            progress: 55,
            detail: `Confidence: ${Math.round(selectedProfile.confidenceScore * 100)}%`,
            timestamp: Date.now()
          });
        } else {
          // Fallback to simple search
          profileUrl = await this.searchProfileWithProgress(query, progressCallback, debugCallback);
          if (!profileUrl) {
            throw new Error('Profile not found in search results');
          }
        }
      }

      // Step 6: Scrape the selected profile
      this.reportProgress(progressCallback, {
        step: 'scrape',
        message: 'Extracting profile information...',
        progress: 70,
        timestamp: Date.now()
      });

      const profile = await this.scrapeProfileWithProgress(profileUrl, progressCallback, debugCallback);

      // Step 7: Complete
      this.reportProgress(progressCallback, {
        step: 'complete',
        message: 'Scraping completed successfully',
        progress: 100,
        timestamp: Date.now()
      });

      // Add debug information to profile
      const result = {
        ...profile,
        debugInfo: debug ? {
          ...this.debugInfo,
          debugSession: debugSession?.sessionId,
          selectedProfile
        } : undefined
      };

      // Provide debug callback with final results
      if (debugCallback) {
        debugCallback({
          ...this.debugInfo,
          selectedProfile,
          profileCandidates: this.debugInfo.profileCandidates
        });
      }

      return result;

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
      // Clean up debug session if it was created here
      if (debugSession && !debug && !visible) {
        try {
          await this.debugService.endDebugSession(debugSession.sessionId);
          this.activeDebugSession = null;
        } catch (cleanupError) {
          logger.warn('Error cleaning up debug session:', cleanupError);
        }
      }

      // Close browser if not in debug mode
      if (this.browser && !visible && !debug && !debugSession) {
        this.browser.close();
        this.browser = null;
      }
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
      }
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
      logger.error('Error checking for 2FA challenge:', error);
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
          logger.debug('Failed to capture 2FA screenshot:', err);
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
      logger.error('Error during 2FA flow:', error);
      this.reportProgress(progressCallback, {
        step: 'error',
        message: `2FA Error: ${error instanceof Error ? error.message : String(error)}`,
        progress: 0,
        timestamp: Date.now()
      });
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
      return { type: 'unknown', instructions: 'Please complete the verification in the browser' };
    }

    try {
      const analysis = await this.browser.webContents.executeJavaScript(`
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

      return analysis;
    } catch (error) {
      logger.error('Error analyzing 2FA challenge:', error);
      return { 
        type: 'unknown', 
        instructions: 'Please complete the two-factor authentication in the browser window' 
      };
    }
  }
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
