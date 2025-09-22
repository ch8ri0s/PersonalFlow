/**
 * LinkedIn Authentication Manager
 *
 * Handles LinkedIn authentication, session management, and 2FA
 */

import { BrowserWindow, session } from 'electron';
import path from 'path';
import fs from 'fs';
import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import {
  LinkedInCredentials,
  AuthState,
  LinkedInError,
  LinkedInErrorType,
  BrowserState,
  DEFAULT_CONFIG
} from './types';

export interface AuthManagerConfig {
  cacheDir: string;
  userAgent?: string;
  browserConfig?: {
    width?: number;
    height?: number;
    show?: boolean;
  };
}

export interface AuthManagerStatus {
  isInitialized: boolean;
  authState: AuthState;
  hasBrowser: boolean;
  lastError?: Error;
}

/**
 * Manages LinkedIn authentication and session lifecycle
 */
export class LinkedInAuthManager {
  private config: Required<AuthManagerConfig>;
  private authState: AuthState;
  private browser: BrowserWindow | null = null;
  private cookiesPath: string;
  private isInitialized: boolean = false;

  constructor(config: AuthManagerConfig) {
    this.config = {
      ...config,
      userAgent: config.userAgent || DEFAULT_CONFIG.userAgent,
      browserConfig: {
        ...DEFAULT_CONFIG.browser,
        ...config.browserConfig
      }
    };

    this.cookiesPath = path.join(this.config.cacheDir, 'linkedin_cookies.json');

    this.authState = {
      isLoggedIn: false,
      sessionValid: false
    };

    // Ensure cache directory exists
    if (!fs.existsSync(this.config.cacheDir)) {
      fs.mkdirSync(this.config.cacheDir, { recursive: true });
    }
  }

  /**
   * Initialize the auth manager
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    logger.info('[LinkedInAuth] Initializing authentication manager');

    try {
      // Load saved cookies if available
      await this.loadSavedSession();

      // Validate the session
      if (this.authState.cookies && this.authState.cookies.length > 0) {
        const isValid = await this.validateSession();
        this.authState.sessionValid = isValid;
        this.authState.isLoggedIn = isValid;

        logger.info('[LinkedInAuth] Session validation result:', { isValid });
      }

      this.isInitialized = true;
      logger.info('[LinkedInAuth] Authentication manager initialized', {
        isLoggedIn: this.authState.isLoggedIn,
        hasCookies: !!(this.authState.cookies?.length)
      });
    } catch (error) {
      logger.error('[LinkedInAuth] Failed to initialize:', { error: error instanceof Error ? error.message : String(error) });
      this.isInitialized = true; // Mark as initialized even on error
      throw new LinkedInError(
        LinkedInErrorType.AUTH_FAILED,
        'Failed to initialize authentication manager',
        error
      );
    }
  }

  /**
   * Perform LinkedIn login with 2FA support
   */
  async login(credentials?: LinkedInCredentials): Promise<ServiceResult<boolean>> {
    try {
      logger.info('[LinkedInAuth] Starting login process');

      this.authState.lastLoginAttempt = new Date();

      // Close any existing browser
      if (this.browser) {
        await this.closeBrowser();
      }

      // Create new browser window
      this.browser = await this.createLoginBrowser();

      // Navigate to login page
      await this.browser.loadURL('https://www.linkedin.com/login');

      // Wait for initial page load
      await new Promise(resolve => setTimeout(resolve, 3000));

      const currentUrl = this.browser.webContents.getURL();

      // Check if already logged in
      if (currentUrl.includes('feed') || currentUrl.includes('/in/')) {
        logger.info('[LinkedInAuth] Already logged in');
        this.authState.isLoggedIn = true;
        this.authState.sessionValid = true;
        this.authState.lastSuccessfulLogin = new Date();
        await this.saveCookies();

        // Close browser after successful auto-login
        setTimeout(() => this.closeBrowser(), 2000);

        return ServiceResultBuilder.success(true);
      }

      // If credentials provided, attempt automated login
      if (credentials) {
        const result = await this.performAutomatedLogin(credentials);
        if (!result) {
          return ServiceResultBuilder.error('Automated login failed');
        }
      }

      // Wait for manual login or 2FA completion
      const success = await this.waitForLoginCompletion();

      if (success) {
        this.authState.isLoggedIn = true;
        this.authState.sessionValid = true;
        this.authState.lastSuccessfulLogin = new Date();
        await this.saveCookies();

        logger.info('[LinkedInAuth] Login successful');
        return ServiceResultBuilder.success(true);
      } else {
        logger.warn('[LinkedInAuth] Login failed or cancelled');
        return ServiceResultBuilder.error('Login failed or was cancelled');
      }

    } catch (error) {
      logger.error('[LinkedInAuth] Login error:', { error: error instanceof Error ? error.message : String(error) });
      this.authState.isLoggedIn = false;
      return ServiceResultBuilder.fromError(
        error,
        'Failed to complete LinkedIn login'
      );
    } finally {
      // Clean up browser if still open after a delay
      if (this.browser) {
        setTimeout(() => this.closeBrowser(), 5000);
      }
    }
  }

  /**
   * Perform automated login with credentials
   */
  private async performAutomatedLogin(credentials: LinkedInCredentials): Promise<boolean> {
    try {
      if (!this.browser) {
        return false;
      }

      logger.info('[LinkedInAuth] Attempting automated login');

      // Fill in credentials
      await this.browser.webContents.executeJavaScript(`
        (function() {
          const emailInput = document.getElementById('username');
          const passwordInput = document.getElementById('password');
          const submitButton = document.querySelector('button[type="submit"]');

          if (emailInput && passwordInput && submitButton) {
            emailInput.value = '${credentials.email}';
            passwordInput.value = '${credentials.password.replace(/'/g, "\\'")}';
            submitButton.click();
            return true;
          }
          return false;
        })()
      `);

      // Wait for navigation
      await new Promise(resolve => setTimeout(resolve, 5000));

      // Check for 2FA requirement
      const requires2FA = await this.check2FARequired();
      if (requires2FA) {
        logger.info('[LinkedInAuth] 2FA verification required');
        this.authState.requires2FA = true;

        // Show browser for manual 2FA entry
        this.browser.show();
        this.browser.focus();

        return await this.waitFor2FACompletion();
      }

      // Check if login was successful
      const currentUrl = this.browser.webContents.getURL();
      return currentUrl.includes('feed') || currentUrl.includes('/in/');

    } catch (error) {
      logger.error('[LinkedInAuth] Automated login failed:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Check if 2FA is required
   */
  private async check2FARequired(): Promise<boolean> {
    if (!this.browser) {
      return false;
    }

    try {
      const has2FA = await this.browser.webContents.executeJavaScript(`
        (function() {
          const url = window.location.href;
          const pageContent = document.body.innerText.toLowerCase();

          return url.includes('checkpoint') ||
                 url.includes('challenge') ||
                 url.includes('two-step') ||
                 pageContent.includes('verification code') ||
                 pageContent.includes('two-step verification') ||
                 pageContent.includes('enter the code');
        })()
      `);

      return has2FA;
    } catch (error) {
      logger.error('[LinkedInAuth] Failed to check for 2FA:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Wait for 2FA completion
   */
  private async waitFor2FACompletion(): Promise<boolean> {
    const maxWaitTime = 120000; // 2 minutes
    const checkInterval = 2000; // 2 seconds
    const startTime = Date.now();

    logger.info('[LinkedInAuth] Waiting for 2FA completion');

    while (Date.now() - startTime < maxWaitTime) {
      if (!this.browser || this.browser.isDestroyed()) {
        return false;
      }

      try {
        const currentUrl = this.browser.webContents.getURL();

        // Check if we've moved past 2FA
        if (currentUrl.includes('feed') || currentUrl.includes('/in/')) {
          logger.info('[LinkedInAuth] 2FA completed successfully');
          return true;
        }

        // Check if still on 2FA page
        const still2FA = await this.check2FARequired();
        if (!still2FA && !currentUrl.includes('login')) {
          // We've moved past 2FA but not to feed - might be profile completion
          logger.info('[LinkedInAuth] Moved past 2FA, checking final status');
          await new Promise(resolve => setTimeout(resolve, 3000));
          return true;
        }

      } catch (error) {
        logger.error('[LinkedInAuth] Error checking 2FA status:', { error: error instanceof Error ? error.message : String(error) });
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    logger.warn('[LinkedInAuth] 2FA completion timeout');
    return false;
  }

  /**
   * Wait for manual login completion
   */
  private async waitForLoginCompletion(): Promise<boolean> {
    const maxWaitTime = 300000; // 5 minutes
    const checkInterval = 2000; // 2 seconds
    const startTime = Date.now();

    logger.info('[LinkedInAuth] Waiting for login completion');

    while (Date.now() - startTime < maxWaitTime) {
      if (!this.browser || this.browser.isDestroyed()) {
        return false;
      }

      try {
        const currentUrl = this.browser.webContents.getURL();

        // Check if login successful
        if (currentUrl.includes('feed') || currentUrl.includes('/in/')) {
          logger.info('[LinkedInAuth] Login completed successfully');
          return true;
        }

      } catch (error) {
        logger.error('[LinkedInAuth] Error checking login status:', { error: error instanceof Error ? error.message : String(error) });
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    logger.warn('[LinkedInAuth] Login completion timeout');
    return false;
  }

  /**
   * Create browser window for login
   */
  private async createLoginBrowser(): Promise<BrowserWindow> {
    logger.info('[LinkedInAuth] Creating login browser window');

    const browser = new BrowserWindow({
      ...this.config.browserConfig,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'persist:linkedin',
        webSecurity: true
      },
      title: 'LinkedIn Login - PersonalFlow CRM',
      resizable: true,
      minimizable: false,
      maximizable: true,
      alwaysOnTop: false,
      skipTaskbar: false,
      closable: true,
      x: 100,
      y: 100
    });

    // Set user agent
    browser.webContents.setUserAgent(this.config.userAgent);

    // Show and focus the window
    browser.show();
    browser.center();
    browser.focus();
    browser.setAlwaysOnTop(true, 'screen-saver');
    browser.moveTop();

    // Log window state
    logger.info('[LinkedInAuth] Browser window created:', {
      isVisible: browser.isVisible(),
      isFocused: browser.isFocused(),
      bounds: browser.getBounds()
    });

    // Add error handling
    browser.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
      logger.error('[LinkedInAuth] Page load failed:', { errorCode, errorDescription });
    });

    return browser;
  }

  /**
   * Validate current session
   */
  async validateSession(): Promise<boolean> {
    try {
      logger.info('[LinkedInAuth] Validating session');

      if (!this.authState.cookies || this.authState.cookies.length === 0) {
        logger.info('[LinkedInAuth] No cookies available for validation');
        return false;
      }

      // Create hidden browser for validation
      const browser = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          partition: 'persist:linkedin'
        }
      });

      browser.webContents.setUserAgent(this.config.userAgent);

      try {
        // Navigate to LinkedIn
        await browser.loadURL('https://www.linkedin.com/feed/');

        // Wait for page to load
        await new Promise(resolve => setTimeout(resolve, 5000));

        const currentUrl = browser.webContents.getURL();
        const isValid = currentUrl.includes('feed') || currentUrl.includes('/in/');

        logger.info('[LinkedInAuth] Session validation result:', { isValid, currentUrl });

        return isValid;

      } finally {
        browser.close();
      }

    } catch (error) {
      logger.error('[LinkedInAuth] Session validation failed:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }

  /**
   * Save cookies to file
   */
  private async saveCookies(): Promise<void> {
    try {
      const ses = session.fromPartition('persist:linkedin');
      const cookies = await ses.cookies.get({});

      this.authState.cookies = cookies;

      fs.writeFileSync(
        this.cookiesPath,
        JSON.stringify(cookies, null, 2),
        'utf8'
      );

      logger.info('[LinkedInAuth] Cookies saved:', { count: cookies.length });
    } catch (error) {
      logger.error('[LinkedInAuth] Failed to save cookies:', { error: error instanceof Error ? error.message : String(error) });
      throw new LinkedInError(
        LinkedInErrorType.AUTH_FAILED,
        'Failed to save session cookies',
        error
      );
    }
  }

  /**
   * Load saved session from disk
   */
  private async loadSavedSession(): Promise<void> {
    try {
      if (!fs.existsSync(this.cookiesPath)) {
        logger.info('[LinkedInAuth] No saved cookies found');
        return;
      }

      const cookiesData = fs.readFileSync(this.cookiesPath, 'utf8');
      const cookies = JSON.parse(cookiesData);

      if (cookies && cookies.length > 0) {
        // Restore cookies to session
        const ses = session.fromPartition('persist:linkedin');

        for (const cookie of cookies) {
          await ses.cookies.set(cookie);
        }

        this.authState.cookies = cookies;

        logger.info('[LinkedInAuth] Loaded saved cookies:', { count: cookies.length });
      }
    } catch (error) {
      logger.error('[LinkedInAuth] Failed to load saved session:', { error: error instanceof Error ? error.message : String(error) });
      // Don't throw - this is not critical
    }
  }

  /**
   * Logout and clear session
   */
  async logout(): Promise<ServiceResult<void>> {
    try {
      logger.info('[LinkedInAuth] Logging out');

      // Clear session cookies
      const ses = session.fromPartition('persist:linkedin');
      await ses.clearStorageData();

      // Delete saved cookies file
      if (fs.existsSync(this.cookiesPath)) {
        fs.unlinkSync(this.cookiesPath);
      }

      // Reset auth state
      this.authState = {
        isLoggedIn: false,
        sessionValid: false
      };

      // Close browser if open
      await this.closeBrowser();

      logger.info('[LinkedInAuth] Logout completed');
      return ServiceResultBuilder.success(undefined);

    } catch (error) {
      logger.error('[LinkedInAuth] Logout failed:', { error: error instanceof Error ? error.message : String(error) });
      return ServiceResultBuilder.fromError(error, 'Failed to logout');
    }
  }

  /**
   * Close browser window
   */
  private async closeBrowser(): Promise<void> {
    if (this.browser && !this.browser.isDestroyed()) {
      logger.info('[LinkedInAuth] Closing browser window');
      this.browser.close();
      this.browser = null;
    }
  }

  /**
   * Get current authentication state
   */
  getAuthState(): AuthState {
    return { ...this.authState };
  }

  /**
   * Get browser state
   */
  getBrowserState(): BrowserState {
    return {
      browser: this.browser,
      userAgent: this.config.userAgent,
      isVisible: this.browser?.isVisible() || false,
      isDebugMode: false
    };
  }

  /**
   * Get status for monitoring
   */
  getStatus(): AuthManagerStatus {
    return {
      isInitialized: this.isInitialized,
      authState: this.getAuthState(),
      hasBrowser: !!this.browser && !this.browser.isDestroyed()
    };
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    logger.info('[LinkedInAuth] Cleaning up resources');
    await this.closeBrowser();
  }
}