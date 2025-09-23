/**
 * LinkedIn Session Service
 *
 * Manages authenticated browser sessions for LinkedIn data extraction.
 * Creates hidden browser windows with authenticated sessions to fetch profile and company data.
 */

import { BrowserWindow, session, Session } from 'electron';
import { logger } from '../../utils/logger';
import { BaseService } from '../BaseService';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { LinkedInCredentialManager } from './credentials/LinkedInCredentialManager';
import { LinkedInDataExtractor } from './LinkedInDataExtractor';
import { LinkedInRateLimiter } from './LinkedInRateLimiter';

export interface LinkedInProfileData {
  profileUrl: string;
  name: string;
  headline?: string;
  location?: string;
  company?: string;
  companyUrl?: string;
  position?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration?: string;
    description?: string;
  }>;
  education?: Array<{
    school: string;
    degree?: string;
    field?: string;
    dates?: string;
  }>;
  skills?: string[];
  imageUrl?: string;
  about?: string;
  contactInfo?: {
    email?: string;
    phone?: string;
    website?: string;
  };
}

export interface LinkedInCompanyData {
  companyUrl: string;
  name: string;
  industry?: string;
  size?: string;
  headquarters?: string;
  founded?: string;
  description?: string;
  website?: string;
  specialties?: string[];
  imageUrl?: string;
}

/**
 * Service for managing LinkedIn authenticated sessions and data extraction
 */
export class LinkedInSessionService extends BaseService {
  private linkedInSession: Session | null = null;
  private credentialManager: LinkedInCredentialManager;
  private dataExtractor: LinkedInDataExtractor;
  private rateLimiter: LinkedInRateLimiter;
  private browserWindow: BrowserWindow | null = null;

  constructor(credentialManager: LinkedInCredentialManager) {
    super('LinkedInSessionService');
    this.credentialManager = credentialManager;
    this.dataExtractor = new LinkedInDataExtractor();
    this.rateLimiter = new LinkedInRateLimiter();
  }

  /**
   * Initialize the service
   */
  protected async initializeService(): Promise<void> {
    try {
      // Create a persistent session for LinkedIn
      this.linkedInSession = session.fromPartition('persist:linkedin', {
        cache: true
      });

      // Set up session preferences
      await this.linkedInSession.setUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      );

      // Load stored session cookies if available
      await this.restoreSessionCookies();

      logger.info('LinkedIn session service initialized');
    } catch (error) {
      logger.error('Failed to initialize LinkedIn session service', { error });
      throw error;
    }
  }

  /**
   * Restore session cookies from storage
   */
  private async restoreSessionCookies(): Promise<void> {
    const cookiesJson = this.credentialManager.getSessionCookies();
    if (!cookiesJson || !this.linkedInSession) {
      return;
    }

    try {
      const cookies = JSON.parse(cookiesJson);
      for (const cookie of cookies) {
        await this.linkedInSession.cookies.set({
          url: 'https://www.linkedin.com',
          ...cookie
        });
      }
      logger.info('LinkedIn session cookies restored');
    } catch (error) {
      logger.error('Failed to restore LinkedIn session cookies', { error });
    }
  }

  /**
   * Save current session cookies
   */
  private async saveSessionCookies(): Promise<void> {
    if (!this.linkedInSession) {
      return;
    }

    try {
      const cookies = await this.linkedInSession.cookies.get({ domain: '.linkedin.com' });
      const cookiesJson = JSON.stringify(cookies);
      await this.credentialManager.updateSessionCookies(cookiesJson);
      logger.info('LinkedIn session cookies saved');
    } catch (error) {
      logger.error('Failed to save LinkedIn session cookies', { error });
    }
  }

  /**
   * Create a hidden browser window for data extraction
   */
  private async createBrowserWindow(): Promise<BrowserWindow> {
    if (this.browserWindow && !this.browserWindow.isDestroyed()) {
      return this.browserWindow;
    }

    this.browserWindow = new BrowserWindow({
      width: 1280,
      height: 800,
      show: false, // Hidden window
      webPreferences: {
        session: this.linkedInSession!,
        nodeIntegration: false,
        contextIsolation: true,
        webSecurity: true
      }
    });

    // Handle window closed event
    this.browserWindow.on('closed', () => {
      this.browserWindow = null;
    });

    return this.browserWindow;
  }

  /**
   * Check if user is logged in to LinkedIn
   */
  private async checkLoginStatus(window: BrowserWindow): Promise<boolean> {
    try {
      await window.loadURL('https://www.linkedin.com/feed/');

      // Wait for page to load
      await new Promise(resolve => setTimeout(resolve, 2000));

      // Check if we're on the feed page (logged in) or redirected to login
      const url = window.webContents.getURL();
      const isLoggedIn = url.includes('/feed') && !url.includes('/login');

      if (isLoggedIn) {
        // Save updated cookies
        await this.saveSessionCookies();
      }

      return isLoggedIn;
    } catch (error) {
      logger.error('Failed to check LinkedIn login status', { error });
      return false;
    }
  }

  /**
   * Perform LinkedIn login if needed
   */
  async ensureAuthenticated(): Promise<ServiceResult<boolean>> {
    try {
      const window = await this.createBrowserWindow();
      const isLoggedIn = await this.checkLoginStatus(window);

      if (!isLoggedIn) {
        logger.warn('LinkedIn session expired - re-authentication required');
        return ServiceResultBuilder.error('LinkedIn session expired. Please reconnect through Settings.');
      }

      return ServiceResultBuilder.success(true);
    } catch (error) {
      logger.error('Failed to ensure LinkedIn authentication', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to verify LinkedIn session');
    }
  }

  /**
   * Search for a LinkedIn profile
   */
  private async searchForProfile(
    window: BrowserWindow,
    query: string
  ): Promise<string | null> {
    try {
      // Perform search
      const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
      await window.loadURL(searchUrl);

      // Wait for search results
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Extract first profile URL from search results
      const profileUrl = await window.webContents.executeJavaScript(`
        (() => {
          const firstResult = document.querySelector('.search-results__list li a.app-aware-link');
          return firstResult ? firstResult.href : null;
        })()
      `);

      return profileUrl;
    } catch (error) {
      logger.error('Failed to search for LinkedIn profile', { error, query });
      return null;
    }
  }

  /**
   * Fetch LinkedIn profile data
   */
  async fetchProfile(profileIdentifier: string): Promise<ServiceResult<LinkedInProfileData>> {
    try {
      // Check rate limit
      const canProceed = await this.rateLimiter.checkLimit('profile');
      if (!canProceed) {
        return ServiceResultBuilder.error('Rate limit exceeded. Please try again later.');
      }

      // Ensure authenticated
      const authResult = await this.ensureAuthenticated();
      if (!authResult.success) {
        return ServiceResultBuilder.error(authResult.error || 'Authentication failed');
      }

      const window = await this.createBrowserWindow();
      let profileUrl = profileIdentifier;

      // If not a URL, search for the profile
      if (!profileIdentifier.startsWith('http')) {
        const searchResult = await this.searchForProfile(window, profileIdentifier);
        if (!searchResult) {
          return ServiceResultBuilder.error('Profile not found');
        }
        profileUrl = searchResult;
      }

      // Load profile page
      await window.loadURL(profileUrl);

      // Wait for page to load
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Extract profile data using DataExtractor
      const extractedData = await this.dataExtractor.extractProfileData(window);

      if (!extractedData) {
        return ServiceResultBuilder.error('Failed to extract profile data');
      }

      // Record the request for rate limiting
      await this.rateLimiter.recordRequest('profile');

      // Add delay to appear more human-like
      await new Promise(resolve => setTimeout(resolve, 2000));

      return ServiceResultBuilder.success(extractedData);
    } catch (error) {
      logger.error('Failed to fetch LinkedIn profile', { error, profileIdentifier });
      return ServiceResultBuilder.fromError(error, 'Failed to fetch LinkedIn profile');
    }
  }

  /**
   * Fetch LinkedIn company data
   */
  async fetchCompany(companyIdentifier: string): Promise<ServiceResult<LinkedInCompanyData>> {
    try {
      // Check rate limit
      const canProceed = await this.rateLimiter.checkLimit('company');
      if (!canProceed) {
        return ServiceResultBuilder.error('Rate limit exceeded. Please try again later.');
      }

      // Ensure authenticated
      const authResult = await this.ensureAuthenticated();
      if (!authResult.success) {
        return ServiceResultBuilder.error(authResult.error || 'Authentication failed');
      }

      const window = await this.createBrowserWindow();
      let companyUrl = companyIdentifier;

      // If not a URL, search for the company
      if (!companyIdentifier.startsWith('http')) {
        const searchUrl = `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(companyIdentifier)}`;
        await window.loadURL(searchUrl);
        await new Promise(resolve => setTimeout(resolve, 3000));

        // Extract first company URL
        companyUrl = await window.webContents.executeJavaScript(`
          (() => {
            const firstResult = document.querySelector('.search-results__list li a.app-aware-link');
            return firstResult ? firstResult.href : null;
          })()
        `) || companyIdentifier;
      }

      // Ensure it's a company about page
      if (!companyUrl.includes('/about')) {
        companyUrl = companyUrl.replace(/\/$/, '') + '/about/';
      }

      // Load company page
      await window.loadURL(companyUrl);
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Extract company data
      const extractedData = await this.dataExtractor.extractCompanyData(window);

      if (!extractedData) {
        return ServiceResultBuilder.error('Failed to extract company data');
      }

      // Record the request for rate limiting
      await this.rateLimiter.recordRequest('company');

      // Add delay
      await new Promise(resolve => setTimeout(resolve, 2000));

      return ServiceResultBuilder.success(extractedData);
    } catch (error) {
      logger.error('Failed to fetch LinkedIn company', { error, companyIdentifier });
      return ServiceResultBuilder.fromError(error, 'Failed to fetch LinkedIn company');
    }
  }

  /**
   * Clean up browser window
   */
  private closeBrowserWindow(): void {
    if (this.browserWindow && !this.browserWindow.isDestroyed()) {
      this.browserWindow.close();
      this.browserWindow = null;
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    this.closeBrowserWindow();
    if (this.linkedInSession) {
      await this.saveSessionCookies();
    }
    logger.info('LinkedIn session service shut down');
  }
}