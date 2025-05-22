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
   * Initialize the LinkedIn scraper service
   */
  async initialize(): Promise<boolean> {
    if (this._initialized) {
      return this.isLoggedIn;
    }
    
    try {
      // Load LinkedIn credentials
      const credentials = await this.credentialsService.getCredentials();
      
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
      return false;
    }
  }
  
  /**
   * Set LinkedIn credentials
   */
  async setCredentials(email: string, password: string): Promise<boolean> {
    if (!email || !password) {
      throw new Error('Email and password are required');
    }
    
    try {
      // Save credentials securely
      await this.credentialsService.saveCredentials({
        email,
        password,
        lastValidated: new Date().toISOString()
      });
      
      // Attempt to login with these credentials
      return await this.login();
    } catch (error) {
      this.logError('Error setting LinkedIn credentials:', error);
      return false;
    }
  }
  
  /**
   * Log in to LinkedIn using stored credentials
   */
  async login(): Promise<boolean> {
    try {
      const credentials = await this.credentialsService.getCredentials();
      if (!credentials) {
        logger.warn('No LinkedIn credentials available');
        return false;
      }
      
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
      
      // Create a new browser window for login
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
      
      // Set user agent to avoid detection
      this.browser.webContents.setUserAgent(this.userAgent);
      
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
        return true;
      }
      
      // Fill in the login form
      await this.browser.webContents.executeJavaScript(`
        document.getElementById('username').value = '${credentials.email}';
        document.getElementById('password').value = '${credentials.password}';
        document.querySelector('button[type="submit"]').click();
      `);
      
      // Wait for navigation after login
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // Check if login was successful
      const currentUrl = this.browser.webContents.getURL();
      this.isLoggedIn = currentUrl.includes('feed') || !currentUrl.includes('login');
      
      if (this.isLoggedIn) {
        logger.info('Successfully logged in to LinkedIn');
        
        // Update last validated timestamp
        await this.credentialsService.updateLastValidated(new Date().toISOString());
        
        // Save cookies for future sessions
        await this.saveCookies();
      } else {
        logger.warn('Failed to log in to LinkedIn');
        
        // Check for login errors
        const errorText = await this.browser.webContents.executeJavaScript(`
          const errorElement = document.querySelector('.alert-content');
          errorElement ? errorElement.textContent : '';
        `);
        
        if (errorText) {
          logger.error(`LinkedIn login error: ${errorText}`);
        }
      }
      
      return this.isLoggedIn;
    } catch (error) {
      this.logError('Error during LinkedIn login:', error);
      return false;
    } finally {
      if (this.browser) {
        this.browser.close();
        this.browser = null;
      }
    }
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