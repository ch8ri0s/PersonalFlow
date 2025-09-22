/**
 * LinkedIn Browser Manager
 *
 * Manages browser windows and navigation for LinkedIn scraping
 */

import { BrowserWindow, session } from 'electron';
import { logger } from '../../../utils/logger';
import {
  BrowserState,
  LinkedInError,
  LinkedInErrorType,
  ScrapingOptions,
  DEFAULT_CONFIG
} from './types';

export interface BrowserManagerConfig {
  userAgent?: string;
  partition?: string;
  defaultTimeout?: number;
  debugMode?: boolean;
}

export interface BrowserManagerStatus {
  hasBrowser: boolean;
  isNavigating: boolean;
  currentUrl?: string;
  debugMode: boolean;
  pagesVisited: number;
}

/**
 * Manages browser lifecycle and navigation for LinkedIn scraping
 */
export class LinkedInBrowserManager {
  private config: Required<BrowserManagerConfig>;
  private browser: BrowserWindow | null = null;
  private isNavigating: boolean = false;
  private pagesVisited: number = 0;
  private debugToolbar: BrowserWindow | null = null;

  constructor(config: BrowserManagerConfig = {}) {
    this.config = {
      userAgent: config.userAgent || DEFAULT_CONFIG.userAgent,
      partition: config.partition || 'persist:linkedin',
      defaultTimeout: config.defaultTimeout || DEFAULT_CONFIG.scraping.timeout,
      debugMode: config.debugMode || false
    };
  }

  /**
   * Create or get existing browser window
   */
  async getBrowser(options: ScrapingOptions = {}): Promise<BrowserWindow> {
    if (!this.browser || this.browser.isDestroyed()) {
      this.browser = await this.createBrowser(options);
    }

    return this.browser;
  }

  /**
   * Create new browser window
   */
  private async createBrowser(options: ScrapingOptions): Promise<BrowserWindow> {
    logger.info('[BrowserManager] Creating browser window', { debug: options.debug });

    const browser = new BrowserWindow({
      width: DEFAULT_CONFIG.browser.width,
      height: DEFAULT_CONFIG.browser.height,
      show: options.debug || !options.headless,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: this.config.partition,
        webSecurity: true
      }
    });

    // Set user agent
    browser.webContents.setUserAgent(this.config.userAgent);

    // Add error handlers
    browser.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
      logger.error('[BrowserManager] Page load failed', {
        errorCode,
        errorDescription,
        url: validatedURL
      });
    });

    // @ts-ignore: Electron type definitions may be outdated
    browser.webContents.once('crashed', () => {
      logger.error('[BrowserManager] Browser crashed');
      this.browser = null;
    });

    // Add console logging in debug mode
    if (options.debug || this.config.debugMode) {
      browser.webContents.on('console-message', (event, level, message) => {
        logger.debug(`[Browser Console] [${level}] ${message}`);
      });
    }

    // Handle new window requests (block popups)
    browser.webContents.setWindowOpenHandler(() => {
      return { action: 'deny' };
    });

    logger.info('[BrowserManager] Browser created successfully');
    return browser;
  }

  /**
   * Navigate to a URL with retry logic
   */
  async navigate(url: string, options: ScrapingOptions = {}): Promise<void> {
    const browser = await this.getBrowser(options);
    const maxRetries = options.maxRetries || DEFAULT_CONFIG.scraping.maxRetries;
    const retryDelay = options.retryDelay || DEFAULT_CONFIG.scraping.retryDelay;

    this.isNavigating = true;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        logger.info('[BrowserManager] Navigating to URL', { url, attempt });

        await browser.loadURL(url);

        // Wait for page to start loading
        await this.waitForPageLoad(browser, options);

        this.pagesVisited++;
        this.isNavigating = false;

        logger.info('[BrowserManager] Navigation successful', { url });
        return;

      } catch (error) {
        logger.warn('[BrowserManager] Navigation attempt failed', {
          url,
          attempt,
          maxRetries,
          error: error instanceof Error ? error.message : 'Unknown error'
        });

        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, retryDelay));
        } else {
          this.isNavigating = false;
          throw new LinkedInError(
            LinkedInErrorType.NETWORK_ERROR,
            `Failed to navigate to ${url} after ${maxRetries} attempts`,
            { url, error }
          );
        }
      }
    }
  }

  /**
   * Wait for page to load
   */
  private async waitForPageLoad(
    browser: BrowserWindow,
    options: ScrapingOptions
  ): Promise<void> {
    const timeout = options.timeout || this.config.defaultTimeout;
    const waitForSelector = options.waitForSelector;

    // Wait for DOM ready
    await browser.webContents.executeJavaScript(`
      new Promise((resolve) => {
        if (document.readyState === 'complete' || document.readyState === 'interactive') {
          resolve();
        } else {
          document.addEventListener('DOMContentLoaded', resolve);
        }
      })
    `);

    // Wait for specific selector if provided
    if (waitForSelector) {
      await this.waitForSelector(browser, waitForSelector, timeout);
    }

    // Additional wait for dynamic content
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  /**
   * Wait for a selector to appear
   */
  async waitForSelector(
    browser: BrowserWindow,
    selector: string,
    timeout: number = 30000
  ): Promise<void> {
    const startTime = Date.now();
    const checkInterval = 500;

    logger.debug('[BrowserManager] Waiting for selector', { selector, timeout });

    while (Date.now() - startTime < timeout) {
      try {
        const exists = await browser.webContents.executeJavaScript(`
          !!document.querySelector('${selector.replace(/'/g, "\\'")}')
        `);

        if (exists) {
          logger.debug('[BrowserManager] Selector found', { selector });
          return;
        }
      } catch (error) {
        logger.debug('[BrowserManager] Selector check error', { selector, error });
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    throw new LinkedInError(
      LinkedInErrorType.TIMEOUT_ERROR,
      `Timeout waiting for selector: ${selector}`,
      { selector, timeout }
    );
  }

  /**
   * Execute JavaScript in the browser
   */
  async executeScript<T = any>(script: string): Promise<T> {
    if (!this.browser || this.browser.isDestroyed()) {
      throw new LinkedInError(
        LinkedInErrorType.BROWSER_ERROR,
        'No active browser window'
      );
    }

    try {
      const result = await this.browser.webContents.executeJavaScript(script);
      return result as T;
    } catch (error) {
      logger.error('[BrowserManager] Script execution failed', { error });
      throw new LinkedInError(
        LinkedInErrorType.BROWSER_ERROR,
        'Failed to execute script',
        { script, error }
      );
    }
  }

  /**
   * Scroll page
   */
  async scrollPage(distance: number = 500): Promise<void> {
    await this.executeScript(`window.scrollBy(0, ${distance})`);
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  /**
   * Scroll to bottom of page
   */
  async scrollToBottom(): Promise<void> {
    await this.executeScript(`
      window.scrollTo(0, document.body.scrollHeight);
    `);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  /**
   * Take screenshot
   */
  async takeScreenshot(): Promise<Buffer> {
    if (!this.browser || this.browser.isDestroyed()) {
      throw new LinkedInError(
        LinkedInErrorType.BROWSER_ERROR,
        'No active browser window for screenshot'
      );
    }

    try {
      const image = await this.browser.webContents.capturePage();
      return image.toPNG();
    } catch (error) {
      logger.error('[BrowserManager] Screenshot failed', { error });
      throw new LinkedInError(
        LinkedInErrorType.BROWSER_ERROR,
        'Failed to take screenshot',
        error
      );
    }
  }

  /**
   * Setup debug toolbar
   */
  async setupDebugToolbar(title: string = 'Debug'): Promise<void> {
    if (this.debugToolbar && !this.debugToolbar.isDestroyed()) {
      return;
    }

    logger.info('[BrowserManager] Setting up debug toolbar');

    this.debugToolbar = new BrowserWindow({
      width: 400,
      height: 200,
      x: 0,
      y: 0,
      alwaysOnTop: true,
      frame: true,
      resizable: true,
      webPreferences: {
        nodeIntegration: true,
        contextIsolation: false
      }
    });

    const debugHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body {
            font-family: system-ui;
            padding: 10px;
            background: #f0f0f0;
          }
          h3 { margin-top: 0; }
          .status { margin: 5px 0; }
          .url {
            word-break: break-all;
            font-size: 12px;
            color: #666;
          }
        </style>
      </head>
      <body>
        <h3>${title}</h3>
        <div class="status">Pages visited: <span id="pages">0</span></div>
        <div class="url" id="url"></div>
      </body>
      </html>
    `;

    await this.debugToolbar.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(debugHtml)}`);
  }

  /**
   * Update debug toolbar
   */
  async updateDebugToolbar(info: { url?: string; pages?: number }): Promise<void> {
    if (!this.debugToolbar || this.debugToolbar.isDestroyed()) {
      return;
    }

    await this.debugToolbar.webContents.executeJavaScript(`
      ${info.url ? `document.getElementById('url').textContent = '${info.url}';` : ''}
      ${info.pages !== undefined ? `document.getElementById('pages').textContent = '${info.pages}';` : ''}
    `);
  }

  /**
   * Get current URL
   */
  getCurrentUrl(): string | null {
    if (!this.browser || this.browser.isDestroyed()) {
      return null;
    }

    return this.browser.webContents.getURL();
  }

  /**
   * Check if browser is ready
   */
  isReady(): boolean {
    return !!this.browser && !this.browser.isDestroyed();
  }

  /**
   * Clear browser data
   */
  async clearBrowserData(): Promise<void> {
    logger.info('[BrowserManager] Clearing browser data');

    const ses = session.fromPartition(this.config.partition);
    await ses.clearStorageData({
      storages: ['cookies', 'localstorage']
    });

    logger.info('[BrowserManager] Browser data cleared');
  }

  /**
   * Close browser window
   */
  async closeBrowser(): Promise<void> {
    if (this.browser && !this.browser.isDestroyed()) {
      logger.info('[BrowserManager] Closing browser window');
      this.browser.close();
      this.browser = null;
    }

    if (this.debugToolbar && !this.debugToolbar.isDestroyed()) {
      this.debugToolbar.close();
      this.debugToolbar = null;
    }
  }

  /**
   * Get browser state
   */
  getBrowserState(): BrowserState {
    return {
      browser: this.browser,
      userAgent: this.config.userAgent,
      isVisible: this.browser?.isVisible() || false,
      isDebugMode: this.config.debugMode
    };
  }

  /**
   * Get status for monitoring
   */
  getStatus(): BrowserManagerStatus {
    return {
      hasBrowser: this.isReady(),
      isNavigating: this.isNavigating,
      currentUrl: this.getCurrentUrl() || undefined,
      debugMode: this.config.debugMode,
      pagesVisited: this.pagesVisited
    };
  }

  /**
   * Reset statistics
   */
  resetStats(): void {
    this.pagesVisited = 0;
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    logger.info('[BrowserManager] Cleaning up resources');
    await this.closeBrowser();
  }
}