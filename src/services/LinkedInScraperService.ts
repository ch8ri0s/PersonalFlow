// src/services/LinkedInScraperService.ts
import { app, session, BrowserWindow } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from '../utils/logger';
import { SettingsService } from '../types/services';
import { LinkedInScraperService as LinkedInScraperServiceType } from '../types/services';
import { LinkedInCredentialsService } from './LinkedInCredentialsService';
import { Database } from 'better-sqlite3';

interface LinkedInCredentials {
  email: string;
  password: string;
  lastValidated?: string;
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
}

/**
 * Service for scraping LinkedIn profiles using the user's LinkedIn credentials
 */
export default class LinkedInScraperService implements LinkedInScraperServiceType {
  private settingsService: SettingsService;
  private credentialsService: LinkedInCredentialsService;
  private cacheDir: string;
  private cookiesPath: string;
  private isLoggedIn: boolean = false;
  private browser: BrowserWindow | null = null;
  private _initialized: boolean = false;
  private userAgent: string = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  
  constructor(settingsService: SettingsService, db: Database) {
    this.settingsService = settingsService;
    this.credentialsService = new LinkedInCredentialsService(db);
    this.cacheDir = path.join(app.getPath('userData'), 'linkedin_cache');
    this.cookiesPath = path.join(this.cacheDir, 'linkedin_cookies.json');
    
    // Create cache directory if it doesn't exist
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }
  
  /**
   * Initialize the LinkedIn scraper service with startup validation
   */
  async initialize(): Promise<boolean> {
    if (this._initialized) {
      return this.isLoggedIn;
    }
    
    try {
      logger.info('Initializing LinkedIn scraper service');
      
      // Validate credentials on startup
      const credentialStatus = await this.credentialsService.validateCredentialsOnStartup();
      
      if (!credentialStatus.hasCredentials) {
        logger.info('No LinkedIn credentials found on startup');
        this._initialized = true;
        return false;
      }
      
      if (!credentialStatus.accessible) {
        logger.error('LinkedIn credentials found but not accessible on startup');
        this._initialized = true;
        return false;
      }
      
      logger.info('LinkedIn credentials validated on startup', { 
        email: credentialStatus.email,
        lastValidated: credentialStatus.lastValidated
      });
      
      // Check if we have saved session cookies
      if (fs.existsSync(this.cookiesPath)) {
        const cookiesData = fs.readFileSync(this.cookiesPath, 'utf8');
        const cookies = JSON.parse(cookiesData);
        
        if (cookies && cookies.length > 0) {
          // Restore cookies to the session
          const ses = session.defaultSession;
          for (const cookie of cookies) {
            await ses.cookies.set(cookie);
          }
          
          // Validate the session
          this.isLoggedIn = await this.validateSession();
          logger.info(`LinkedIn session validation: ${this.isLoggedIn ? 'Valid' : 'Invalid'}`);
        }
      }
      
      this._initialized = true;
      return this.isLoggedIn;
    } catch (error) {
      this.logError('Failed to initialize LinkedIn scraper service:', error);
      this._initialized = true; // Mark as initialized even on error
      return false;
    }
  }
  
  /**
   * Set LinkedIn credentials with enhanced validation
   */
  async setCredentials(email: string, password: string): Promise<boolean> {
    if (!email || !password) {
      throw new Error('Email and password are required');
    }
    
    try {
      logger.info('Setting new LinkedIn credentials and performing full validation');
      
      // Save credentials securely with enhanced validation
      await this.credentialsService.saveCredentials({
        email,
        password,
        lastValidated: new Date().toISOString()
      });
      
      // Attempt to login with these credentials (includes 2FA support)
      const loginSuccess = await this.login();
      
      if (loginSuccess) {
        logger.info('LinkedIn credentials set and validated successfully');
        return true;
      } else {
        logger.warn('LinkedIn credentials saved but login validation failed');
        return false;
      }
    } catch (error) {
      this.logError('Error setting LinkedIn credentials:', error);
      throw new Error(`Failed to set LinkedIn credentials: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Log in to LinkedIn using stored credentials with enhanced 2FA support
   */
  async login(): Promise<boolean> {
    try {
      const credentials = await this.credentialsService.getCredentials();
      if (!credentials) {
        logger.warn('No LinkedIn credentials available');
        return false;
      }
      
      logger.info('Starting LinkedIn login process with enhanced 2FA support');
      
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
      
      // Create a new browser window for login - ALWAYS VISIBLE FOR 2FA
      this.browser = new BrowserWindow({
        width: 1200,
        height: 800,
        show: true, // Always show for 2FA and transparency
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          partition: 'persist:linkedin',
          webSecurity: true
        },
        title: 'LinkedIn Login - PersonalFlow CRM',
        icon: path.join(__dirname, '../../assets/icon.png'),
        resizable: true,
        minimizable: true,
        maximizable: true
      });
      
      // Set user agent to avoid detection
      this.browser.webContents.setUserAgent(this.userAgent);
      
      // Enhanced error handling for navigation
      this.browser.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
        logger.error('LinkedIn page failed to load:', { errorCode, errorDescription });
      });
      
      logger.info('LinkedIn login window opened - please complete authentication including 2FA if required');
      
      // Navigate to LinkedIn login page
      await this.browser.loadURL('https://www.linkedin.com/login');
      
      // Wait for the page to load
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Check if we're already logged in
      const url = this.browser.webContents.getURL();
      if (url.includes('feed')) {
        logger.info('Already logged in to LinkedIn');
        this.isLoggedIn = true;
        await this.saveCookies();
        await this.credentialsService.updateLastValidated();
        this.browser.close();
        this.browser = null;
        return true;
      }
      
      // Enhanced form filling with better error handling
      const formFillResult = await this.browser.webContents.executeJavaScript(`
        try {
          // Add a status message to the page
          const statusDiv = document.createElement('div');
          statusDiv.id = 'personalflow-status';
          statusDiv.style.cssText = \`
            position: fixed;
            top: 10px;
            right: 10px;
            background: #0073b1;
            color: white;
            padding: 12px 16px;
            border-radius: 8px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 14px;
            font-weight: 500;
            z-index: 10000;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            max-width: 300px;
            word-wrap: break-word;
          \`;
          statusDiv.textContent = 'PersonalFlow CRM: Filling login credentials...';
          document.body.appendChild(statusDiv);
          
          // Enhanced form detection and filling
          const emailField = document.getElementById('username') || 
                           document.querySelector('input[name="session_key"]') ||
                           document.querySelector('input[type="email"]');
          const passwordField = document.getElementById('password') || 
                               document.querySelector('input[name="session_password"]') ||
                               document.querySelector('input[type="password"]');
          
          if (emailField && passwordField) {
            // Clear existing values
            emailField.value = '';
            passwordField.value = '';
            
            // Set new values
            emailField.value = '${credentials.email}';
            passwordField.value = '${credentials.password}';
            
            // Trigger input events for modern forms
            emailField.dispatchEvent(new Event('input', { bubbles: true }));
            passwordField.dispatchEvent(new Event('input', { bubbles: true }));
            
            // Update status
            statusDiv.textContent = 'PersonalFlow CRM: Submitting login form...';
            
            // Find and click submit button
            const submitButton = document.querySelector('button[type="submit"]') ||
                               document.querySelector('button[data-litms-control-urn*="sign-in"]') ||
                               document.querySelector('.btn__primary--large');
            
            if (submitButton) {
              submitButton.click();
              return { success: true, message: 'Form submitted successfully' };
            } else {
              statusDiv.textContent = 'PersonalFlow CRM: Submit button not found - please submit manually';
              statusDiv.style.background = '#f9ab00';
              statusDiv.style.color = '#000';
              return { success: false, message: 'Submit button not found' };
            }
          } else {
            statusDiv.textContent = 'PersonalFlow CRM: Login form not found - please login manually';
            statusDiv.style.background = '#d93025';
            return { success: false, message: 'Login form fields not found' };
          }
        } catch (error) {
          return { success: false, message: 'Error filling form: ' + error.message };
        }
      `);
      
      if (!formFillResult.success) {
        logger.warn('Form filling failed:', formFillResult.message);
      }
      
      // Wait for navigation after login
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // Enhanced 2FA detection and handling
      await this.browser.webContents.executeJavaScript(`
        const statusDiv = document.getElementById('personalflow-status');
        if (statusDiv) {
          statusDiv.textContent = 'PersonalFlow CRM: Checking for two-factor authentication...';
          statusDiv.style.background = '#0073b1';
          statusDiv.style.color = 'white';
        }
      `);
      
      // Check for 2FA challenge
      const requires2FA = await this.check2FAChallenge();
      
      if (requires2FA) {
        logger.info('2FA challenge detected - browser window is visible for user interaction');
        
        // Update status message for 2FA
        await this.browser.webContents.executeJavaScript(`
          const statusDiv = document.getElementById('personalflow-status');
          if (statusDiv) {
            statusDiv.textContent = 'PersonalFlow CRM: Two-Factor Authentication required - Please complete verification';
            statusDiv.style.background = '#f9ab00';
            statusDiv.style.color = '#000';
            statusDiv.style.fontSize = '15px';
            statusDiv.style.fontWeight = '600';
          }
        `);
        
        // Ensure browser is visible and focused
        this.browser.show();
        this.browser.focus();
        this.browser.setAlwaysOnTop(true);
        setTimeout(() => {
          if (this.browser) {
            this.browser.setAlwaysOnTop(false);
          }
        }, 3000); // Remove always on top after 3 seconds
        
        // Wait for 2FA completion (with timeout)
        const twoFASuccess = await this.waitFor2FACompletion();
        
        if (!twoFASuccess) {
          logger.error('2FA authentication failed or timed out');
          await this.browser.webContents.executeJavaScript(`
            const statusDiv = document.getElementById('personalflow-status');
            if (statusDiv) {
              statusDiv.textContent = 'PersonalFlow CRM: 2FA authentication failed or timed out. Please try again.';
              statusDiv.style.background = '#d93025';
              statusDiv.style.color = 'white';
            }
          `);
          return false;
        }
        
        // Update status for success
        await this.browser.webContents.executeJavaScript(`
          const statusDiv = document.getElementById('personalflow-status');
          if (statusDiv) {
            statusDiv.textContent = 'PersonalFlow CRM: 2FA authentication successful!';
            statusDiv.style.background = '#34a853';
            statusDiv.style.color = 'white';
          }
        `);
      }
      
      // Check if login was successful
      const currentUrl = this.browser.webContents.getURL();
      this.isLoggedIn = currentUrl.includes('feed') || 
                       currentUrl.includes('mynetwork') || 
                       currentUrl.includes('in/') ||
                       (!currentUrl.includes('login') && !currentUrl.includes('challenge'));
      
      if (this.isLoggedIn) {
        logger.info('Successfully logged in to LinkedIn');
        
        // Update status for final success
        await this.browser.webContents.executeJavaScript(`
          const statusDiv = document.getElementById('personalflow-status');
          if (statusDiv) {
            statusDiv.textContent = 'PersonalFlow CRM: Login successful! Saving session...';
            statusDiv.style.background = '#34a853';
            statusDiv.style.color = 'white';
            
            // Auto-remove status message after 3 seconds
            setTimeout(() => {
              statusDiv.style.transition = 'opacity 0.5s';
              statusDiv.style.opacity = '0';
              setTimeout(() => statusDiv.remove(), 500);
            }, 3000);
          }
        `);
        
        // Update last validated timestamp
        await this.credentialsService.updateLastValidated();
        
        // Save cookies for future sessions
        await this.saveCookies();
        
        // Close browser after a short delay to show success message
        setTimeout(() => {
          if (this.browser) {
            this.browser.close();
            this.browser = null;
          }
        }, 4000);
      } else {
        logger.warn('Failed to log in to LinkedIn');
        
        // Check for login errors and provide feedback
        const errorInfo = await this.browser.webContents.executeJavaScript(`
          try {
            const errorElement = document.querySelector('.alert-content') ||
                                document.querySelector('.form__label--error') ||
                                document.querySelector('[role="alert"]');
            const errorText = errorElement ? errorElement.textContent.trim() : '';
            
            // Update status for error
            const statusDiv = document.getElementById('personalflow-status');
            if (statusDiv) {
              const displayError = errorText || 'Please check your credentials and try again';
              statusDiv.textContent = 'PersonalFlow CRM: Login failed - ' + displayError;
              statusDiv.style.background = '#d93025';
              statusDiv.style.color = 'white';
              statusDiv.style.maxWidth = '400px';
            }
            
            return { error: errorText, url: window.location.href };
          } catch (e) {
            return { error: '', url: window.location.href };
          }
        `);
        
        if (errorInfo.error) {
          logger.error(`LinkedIn login error: ${errorInfo.error}`);
        }
        
        logger.info('Current URL after failed login:', errorInfo.url);
      }
      
      return this.isLoggedIn;
    } catch (error) {
      this.logError('Error during LinkedIn login:', error);
      
      // Show error in browser if available
      if (this.browser) {
        await this.browser.webContents.executeJavaScript(`
          const statusDiv = document.getElementById('personalflow-status');
          if (statusDiv) {
            statusDiv.textContent = 'PersonalFlow CRM: Login error - ${String(error).replace(/'/g, "\\'")}';
            statusDiv.style.background = '#d93025';
            statusDiv.style.color = 'white';
            statusDiv.style.maxWidth = '400px';
          }
        `).catch(() => {}); // Ignore errors when browser is not available
      }
      
      return false;
    } finally {
      // Enhanced cleanup logic
      if (this.browser && !this.isLoggedIn) {
        // Keep browser open for a few seconds if there was an error for user to see
        setTimeout(() => {
          if (this.browser) {
            this.browser.close();
            this.browser = null;
          }
        }, 10000); // 10 seconds to see error message
      }
    }
  }

  /**
   * Check if LinkedIn is requesting 2FA
   */
  private async check2FAChallenge(): Promise<boolean> {
    if (!this.browser) return false;

    try {
      const has2FAChallenge = await this.browser.webContents.executeJavaScript(`
        // Check for various 2FA challenge indicators
        const indicators = [
          'input[name="pin"]',
          'input[name="challengeId"]',
          'input[name="verification-code"]',
          'input[name="verificationPin"]',
          '.challenge-form',
          '.two-step-verification',
          '[data-testid="two-factor"]',
          'form[action*="challenge"]',
          '.cp-challenge-form'
        ];
        
        const hasFormElements = indicators.some(selector => document.querySelector(selector) !== null);
        
        // Check for challenge text
        const bodyText = document.body.textContent || '';
        const challengeTexts = [
          'verification code',
          'security code',
          'authenticator',
          'two-factor',
          'enter the code'
        ];
        
        const hasTextIndicators = challengeTexts.some(text => 
          bodyText.toLowerCase().includes(text.toLowerCase())
        );
        
        return hasFormElements || hasTextIndicators;
      `);

      const currentUrl = this.browser.webContents.getURL();
      const urlIndicates2FA = currentUrl.includes('challenge') || 
                             currentUrl.includes('verification') ||
                             currentUrl.includes('two-step');

      return has2FAChallenge || urlIndicates2FA;
    } catch (error) {
      this.logError('Error checking for 2FA challenge:', error);
      return false;
    }
  }

  /**
   * Wait for 2FA completion with timeout
   */
  private async waitFor2FACompletion(): Promise<boolean> {
    if (!this.browser) return false;

    const maxWaitTime = 300000; // 5 minutes
    const checkInterval = 3000; // 3 seconds
    let elapsedTime = 0;

    logger.info('Waiting for user to complete 2FA authentication...');

    while (elapsedTime < maxWaitTime) {
      try {
        const currentUrl = this.browser.webContents.getURL();
        
        // Check if user has successfully completed 2FA
        if (currentUrl.includes('feed') || 
            currentUrl.includes('mynetwork') ||
            (!currentUrl.includes('challenge') && 
             !currentUrl.includes('verification') && 
             !currentUrl.includes('login'))) {
          
          logger.info('2FA authentication completed successfully');
          return true;
        }

        // Check if still on challenge page
        const stillOnChallenge = await this.check2FAChallenge();
        if (!stillOnChallenge) {
          // Might have completed, wait a bit and double-check
          await new Promise(resolve => setTimeout(resolve, 2000));
          const finalUrl = this.browser.webContents.getURL();
          if (finalUrl.includes('feed') || finalUrl.includes('mynetwork')) {
            return true;
          }
        }

        await new Promise(resolve => setTimeout(resolve, checkInterval));
        elapsedTime += checkInterval;
        
        // Log progress every 30 seconds
        if (elapsedTime % 30000 === 0) {
          const remainingMinutes = Math.floor((maxWaitTime - elapsedTime) / 60000);
          logger.info(`Still waiting for 2FA completion... ${remainingMinutes} minutes remaining`);
        }
      } catch (error) {
        this.logError('Error while waiting for 2FA:', error);
        break;
      }
    }

    logger.error('2FA authentication timed out');
    return false;
  }
  
  /**
   * Validate the current LinkedIn session
   */
  async validateSession(): Promise<boolean> {
    if (!this.browser) {
      this.browser = new BrowserWindow({
        width: 1200,
        height: 800,
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          partition: 'persist:linkedin'
        }
      });
    }
    
    try {
      await this.browser.loadURL('https://www.linkedin.com/feed/');
      const url = this.browser.webContents.getURL();
      return url.includes('feed');
    } catch (error) {
      this.logError('Error validating LinkedIn session:', error);
      return false;
    } finally {
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
    }
  }
  
  /**
   * Save the current session cookies
   */
  private async saveCookies(): Promise<void> {
    try {
      const ses = session.defaultSession;
      const cookies = await ses.cookies.get({});
      fs.writeFileSync(this.cookiesPath, JSON.stringify(cookies));
    } catch (error) {
      this.logError('Error saving LinkedIn cookies:', error);
    }
  }
  
  /**
   * Scrape a LinkedIn profile
   */
  async scrapeProfile(profileUrl: string): Promise<Record<string, any>> {
    try {
      if (!this.isLoggedIn) {
        await this.login();
      }

      // First search for the profile URL if a query was provided
      if (!profileUrl.includes('linkedin.com')) {
        profileUrl = await this.searchProfile(profileUrl);
        if (!profileUrl) {
          return {};
        }
      }

      // Then scrape the profile
      const profile = await this.scrapeProfileByUrl(profileUrl);
      return profile || {};
    } catch (error) {
      this.logError('Error scraping LinkedIn profile:', error);
      return {};
    }
  }
  
  /**
   * Search for a LinkedIn profile by name or other search terms
   */
  private async searchProfile(query: string): Promise<string> {
    if (!this.browser) {
      this.browser = new BrowserWindow({
        width: 1200,
        height: 800,
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          partition: 'persist:linkedin'
        }
      });
    }

    try {
      // Navigate to LinkedIn search
      await this.browser.loadURL(`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`);
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Get the first profile URL from search results
      const profileUrl = await this.browser.webContents.executeJavaScript(`
        const firstResult = document.querySelector('.search-result__info a.search-result__result-link');
        firstResult ? firstResult.href : '';
      `);

      return profileUrl || '';
    } catch (error) {
      this.logError('Error searching for LinkedIn profile:', error);
      return '';
    } finally {
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
    }
  }
  
  /**
   * Scrape a LinkedIn profile by URL
   */
  private async scrapeProfileByUrl(profileUrl: string): Promise<ScrapedProfile | null> {
    if (!profileUrl) {
      return null;
    }
    
    if (this.browser) {
      this.browser.close();
      this.browser = null;
    }
    
    this.browser = new BrowserWindow({
      width: 1200,
      height: 800,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'persist:linkedin'
      }
    });
    
    this.browser.webContents.setUserAgent(this.userAgent);
    
    try {
      await this.browser.loadURL(profileUrl);
      
      // Wait for profile to load and scroll down to load lazy content
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Scroll down to load all content
      await this.browser.webContents.executeJavaScript(`
        function scrollToBottom() {
          window.scrollTo(0, document.body.scrollHeight);
          return document.body.scrollHeight;
        }
        
        let lastHeight = 0;
        let newHeight = scrollToBottom();
        
        // Scroll multiple times to ensure all content loads
        for (let i = 0; i < 5 && newHeight > lastHeight; i++) {
          lastHeight = newHeight;
          await new Promise(r => setTimeout(r, 1000));
          newHeight = scrollToBottom();
        }
      `);
      
      // Extract profile data
      const profileData = await this.browser.webContents.executeJavaScript(`
        // Helper function to get text content safely
        function getTextContent(selector) {
          const element = document.querySelector(selector);
          return element ? element.textContent.trim() : '';
        }
        
        // Extract profile sections
        const nameElement = document.querySelector('.text-heading-xlarge');
        const headlineElement = document.querySelector('.text-body-medium');
        const locationElement = document.querySelector('.text-body-small.inline.t-black--light.break-words');
        
        // Extract name parts
        const fullName = nameElement ? nameElement.textContent.trim() : '';
        const nameParts = fullName.split(' ');
        const firstName = nameParts.length > 0 ? nameParts[0] : '';
        const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
        
        // Extract company
        let company = '';
        const experienceElements = document.querySelectorAll('li.profile-section-card');
        if (experienceElements.length > 0) {
          const firstExperience = experienceElements[0];
          const companyElement = firstExperience.querySelector('span[aria-hidden="true"]');
          company = companyElement ? companyElement.textContent.trim() : '';
        }
        
        // Extract about text
        const aboutElement = document.getElementById('about')?.parentElement?.nextElementSibling?.querySelector('.display-flex > .visually-hidden');
        const about = aboutElement ? aboutElement.textContent.trim() : '';
        
        // Extract experiences
        const experiences = Array.from(document.querySelectorAll('li.profile-section-card')).map(item => {
          const title = item.querySelector('div.display-flex.align-items-center span.mr1.t-bold span[aria-hidden="true"]')?.textContent.trim() || '';
          const company = item.querySelector('span.t-14.t-normal span[aria-hidden="true"]')?.textContent.trim() || '';
          const dateRange = item.querySelector('span.t-14.t-normal.t-black--light span[aria-hidden="true"]')?.textContent.trim() || '';
          const description = item.querySelector('div.display-flex.align-items-center + .visually-hidden')?.textContent.trim() || '';
          
          return { title, company, dateRange, description };
        });
        
        // Extract education
        const education = Array.from(document.querySelectorAll('section#education-section li')).map(item => {
          const school = item.querySelector('div.display-flex.align-items-center span.mr1.hoverable-link-text span[aria-hidden="true"]')?.textContent.trim() || '';
          const degree = item.querySelector('span.t-14.t-normal span[aria-hidden="true"]')?.textContent.trim() || '';
          const dateRange = item.querySelector('span.t-14.t-normal.t-black--light span[aria-hidden="true"]')?.textContent.trim() || '';
          
          return { school, degree, dateRange };
        });
        
        // Extract skills
        const skills = Array.from(document.querySelectorAll('section#skills-section li span[aria-hidden="true"]')).map(skill => 
          skill.textContent.trim()
        );
        
        // Extract profile image
        const profileImage = document.querySelector('.pv-top-card-profile-picture__image')?.src || '';
        
        // Return structured data
        ({
          firstName,
          lastName,
          headline: headlineElement ? headlineElement.textContent.trim() : '',
          company: { name: company },
          location: { name: locationElement ? locationElement.textContent.trim() : '' },
          about,
          experience: experiences,
          education,
          skills,
          profileUrl: window.location.href,
          profileImageUrl: profileImage
        });
      `);
      
      return {
        ...profileData,
        profileUrl
      } as ScrapedProfile;
    } catch (error) {
      this.logError('Error scraping LinkedIn profile:', error);
      return null;
    } finally {
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
    }
  }
  
  /**
   * Log out from LinkedIn
   */
  async logout(): Promise<void> {
    try {
      // Clear cookies
      if (fs.existsSync(this.cookiesPath)) {
        fs.unlinkSync(this.cookiesPath);
      }
      
      // Clear session
      await session.defaultSession.clearStorageData({
        storages: ['cookies']
      });
      
      // Clear credentials
      await this.credentialsService.clearCredentials();
      
      this.isLoggedIn = false;
      logger.info('Successfully logged out of LinkedIn');
    } catch (error) {
      this.logError('Error during LinkedIn logout:', error);
      throw error;
    }
  }
  
  /**
   * Clean up resources
   */
  async shutdown(): Promise<void> {
    if (this.browser) {
      this.browser.close();
      this.browser = null;
    }
    logger.info('LinkedIn scraper service shut down');
  }

  async scrapeCompany(companyUrl: string): Promise<any> {
    if (!this._initialized) {
      throw new Error('LinkedIn scraper service not initialized');
    }

    try {
      // Get API key from settings
      const apiKey = await this.settingsService.get('linkedin.scraperApiKey');
      if (!apiKey) {
        throw new Error('LinkedIn scraper API key not configured');
      }

      // TODO: Implement actual LinkedIn company scraping logic
      // For now, return mock data
      return {
        success: true,
        data: {
          name: null,
          industry: null,
          size: null,
          location: null,
          description: null,
          website: null,
          founded: null,
          specialties: []
        }
      };
    } catch (error) {
      this.logError('Failed to scrape LinkedIn company:', error);
      throw error;
    }
  }

  isInitialized(): boolean {
    return this._initialized;
  }

  /**
   * Get current credentials
   */
  async getCredentials(): Promise<LinkedInCredentials | null> {
    return this.credentialsService.getCredentials();
  }

  private logError(message: string, error: unknown): void {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(message, { error: errorMessage });
  }
}