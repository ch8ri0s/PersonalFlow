/**
 * Electron Application Fixture for Playwright E2E Tests
 *
 * This fixture provides a consistent, reusable way to launch and manage
 * the PersonalFlow Electron application across all E2E tests.
 *
 * Features:
 * - Proper Electron app launch using `electron.launch()`
 * - Automatic cleanup after each test (app closure)
 * - Test isolation with fresh app state per test
 * - CI/CD compatible with configurable timeouts
 * - Utility methods for common operations
 *
 * Usage:
 * ```typescript
 * import { test, expect } from '../fixtures/electron-app.fixture';
 *
 * test('my test', async ({ electronApp, mainWindow }) => {
 *   // electronApp is the ElectronApplication instance
 *   // mainWindow is the main Page object (excludes DevTools)
 *   await expect(mainWindow.locator('[data-testid="sidebar"]')).toBeVisible();
 * });
 * ```
 *
 * For tests that need custom app launch behavior:
 * ```typescript
 * import { test, electronFixture, LaunchOptions } from '../fixtures/electron-app.fixture';
 *
 * test('custom launch', async () => {
 *   const { electronApp, mainWindow, cleanup } = await electronFixture.launch({
 *     env: { CUSTOM_VAR: 'value' },
 *     timeout: 60000,
 *   });
 *
 *   try {
 *     // your test code
 *   } finally {
 *     await cleanup();
 *   }
 * });
 * ```
 */

import { test as base, _electron as electron, Page, ElectronApplication, expect } from '@playwright/test';
import * as path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
// Tests are always run from project root
const PROJECT_ROOT = cwd();

// Path to the Electron main entry point
const ELECTRON_MAIN_PATH = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');

/**
 * Configuration options for launching the Electron app
 */
export interface LaunchOptions {
  /**
   * Additional environment variables to pass to the Electron process
   */
  env?: Record<string, string>;

  /**
   * Timeout for app launch in milliseconds
   * @default 30000
   */
  timeout?: number;

  /**
   * Whether to disable AI services (recommended for faster tests)
   * @default true
   */
  disableAIServices?: boolean;

  /**
   * Whether to disable Knowledge Graph services
   * @default false
   */
  disableKnowledgeGraph?: boolean;

  /**
   * Whether to use the production build (dist-electron) or development mode
   * @default 'production'
   */
  mode?: 'production' | 'development';

  /**
   * Whether to run in headless mode (not applicable for Electron, kept for API compatibility)
   * @default false
   */
  headless?: boolean;

  /**
   * Custom args to pass to Electron
   */
  args?: string[];
}

/**
 * Result from launching the Electron app
 */
export interface ElectronAppContext {
  /**
   * The Electron application instance
   */
  electronApp: ElectronApplication;

  /**
   * The main application window (excludes DevTools)
   */
  mainWindow: Page;

  /**
   * Cleanup function to close the app properly
   */
  cleanup: () => Promise<void>;
}

/**
 * Extended test fixtures for Electron E2E tests
 */
export interface ElectronTestFixtures {
  /**
   * The Electron application instance
   */
  electronApp: ElectronApplication;

  /**
   * The main application window (excludes DevTools windows)
   */
  mainWindow: Page;
}

/**
 * Default launch options
 */
const DEFAULT_LAUNCH_OPTIONS: Required<LaunchOptions> = {
  env: {},
  timeout: 30000,
  disableAIServices: true,
  disableKnowledgeGraph: false,
  mode: 'production',
  headless: false,
  args: [],
};

/**
 * Core Electron fixture utilities
 */
export const electronFixture = {
  /**
   * Launch the Electron app with the given options
   *
   * @param options - Launch configuration options
   * @returns Context containing the app, main window, and cleanup function
   *
   * @example
   * ```typescript
   * const { electronApp, mainWindow, cleanup } = await electronFixture.launch();
   * try {
   *   await mainWindow.click('button');
   * } finally {
   *   await cleanup();
   * }
   * ```
   */
  async launch(options: LaunchOptions = {}): Promise<ElectronAppContext> {
    const config = { ...DEFAULT_LAUNCH_OPTIONS, ...options };

    // Build environment variables
    const env: Record<string, string> = {
      ...process.env,
      NODE_ENV: 'test',
      TESTING: 'true',
      ...(config.disableAIServices && { DISABLE_AI_SERVICES: 'true' }),
      ...(config.disableKnowledgeGraph && { DISABLE_KNOWLEDGE_GRAPH: 'true' }),
      ...config.env,
    };

    // Determine launch args based on mode
    const launchArgs =
      config.mode === 'production' ? [ELECTRON_MAIN_PATH, ...config.args] : [PROJECT_ROOT, ...config.args];

    // Launch Electron app
    const electronApp = await electron.launch({
      args: launchArgs,
      env: env as NodeJS.ProcessEnv,
      timeout: config.timeout,
    });

    // Get the main window (excluding DevTools)
    const mainWindow = await electronFixture.getMainWindow(electronApp, config.timeout);

    // Wait for app to be ready
    await electronFixture.waitForAppReady(mainWindow);

    const cleanup = async () => {
      try {
        await electronApp.close();
      } catch (error) {
        // App might already be closed
        console.warn('App close warning:', error);
      }
    };

    return { electronApp, mainWindow, cleanup };
  },

  /**
   * Get the main application window, excluding DevTools windows
   *
   * @param electronApp - The Electron application instance
   * @param timeout - Maximum time to wait for the window
   * @returns The main application Page
   */
  async getMainWindow(electronApp: ElectronApplication, timeout: number = 30000): Promise<Page> {
    // Check if windows already exist (in case event already fired)
    let windows = electronApp.windows();

    // If no windows yet, wait for the window event
    if (windows.length === 0) {
      await electronApp.waitForEvent('window', { timeout });
      windows = electronApp.windows();
    }

    const maxAttempts = Math.ceil(timeout / 1000);
    let attempts = 0;

    while (attempts < maxAttempts) {
      const windows = electronApp.windows();

      // Find the main app window (not DevTools)
      for (const window of windows) {
        try {
          const url = window.url();
          const title = await window.title();

          // Skip DevTools windows
          if (url.includes('devtools://') || title === 'DevTools') {
            continue;
          }

          // Look for the main app window
          if (url.includes('localhost') || url.includes('file://') || title.includes('PersonalFlow')) {
            return window;
          }
        } catch {
          // Window might not be ready yet, continue
        }
      }

      // Fallback: use first non-DevTools window
      const nonDevToolsWindows = windows.filter((w) => {
        try {
          return !w.url().includes('devtools://');
        } catch {
          return true;
        }
      });

      if (nonDevToolsWindows.length > 0) {
        return nonDevToolsWindows[0];
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
      attempts++;
    }

    // Last resort fallback
    const window = await electronApp.firstWindow();
    if (window) {
      return window;
    }

    throw new Error('Could not find main application window');
  },

  /**
   * Wait for the application to be fully loaded and ready
   *
   * @param window - The main application window
   * @param timeout - Maximum time to wait for the app to be ready
   */
  async waitForAppReady(window: Page, timeout: number = 15000): Promise<void> {
    await window.waitForLoadState('domcontentloaded');

    // Wait for React app to mount
    await window.waitForTimeout(1000);

    // Try multiple selectors to detect app readiness
    const readinessSelectors = [
      '[data-testid="sidebar"]',
      '.w-16, .w-64, .border-r',
      'text=PersonalFlow, nav a[href="#/contacts"], nav a[href="#/dashboard"]',
      'main, [role="main"], .main-content-wrapper',
      '#root',
    ];

    for (const selector of readinessSelectors) {
      try {
        await window.locator(selector).first().waitFor({ timeout: timeout / readinessSelectors.length });
        // Additional stability wait
        await window.waitForTimeout(500);
        return;
      } catch {
        // Try next selector
        continue;
      }
    }

    // If no selector matched, wait a bit more for React to render
    await window.waitForTimeout(2000);
  },

  /**
   * Reset the application state for test isolation
   *
   * This can be used between tests to ensure clean state.
   * Note: For true isolation, consider using separate test databases.
   *
   * @param window - The main application window
   */
  async resetAppState(window: Page): Promise<void> {
    try {
      // Navigate to dashboard (neutral state)
      const dashboardLink = window.locator('[data-testid="sidebar-expanded-nav-link-dashboard"]');
      if ((await dashboardLink.count()) > 0) {
        await dashboardLink.click();
        await window.waitForTimeout(500);
      }

      // Clear any open modals
      const modals = window.locator('[role="dialog"]');
      if ((await modals.count()) > 0) {
        // Press Escape to close modals
        await window.keyboard.press('Escape');
        await window.waitForTimeout(300);
      }

      // Clear any active search
      const searchInput = window.locator('input[type="search"]');
      if ((await searchInput.count()) > 0 && (await searchInput.isVisible())) {
        await searchInput.clear();
      }
    } catch {
      // State reset is best-effort
      console.warn('Could not fully reset app state');
    }
  },

  /**
   * Take a screenshot for debugging purposes
   *
   * @param window - The main application window
   * @param name - Name for the screenshot file
   * @returns Path to the saved screenshot
   */
  async takeDebugScreenshot(window: Page, name: string): Promise<string> {
    const screenshotPath = path.join(PROJECT_ROOT, 'tests/e2e-results/', `debug-${name}.png`);
    await window.screenshot({ path: screenshotPath });
    return screenshotPath;
  },

  /**
   * Execute JavaScript in the Electron main process
   *
   * @param electronApp - The Electron application instance
   * @param fn - Function to execute in the main process
   * @returns Result of the function
   */
  async evaluateInMainProcess<T>(
    electronApp: ElectronApplication,
    fn: () => T | Promise<T>
  ): Promise<T> {
    return electronApp.evaluate(fn);
  },

  /**
   * Check if the app is in a healthy state
   *
   * @param window - The main application window
   * @returns True if the app appears healthy
   */
  async isAppHealthy(window: Page): Promise<boolean> {
    try {
      // Check for error overlay
      const errorOverlay = window.locator('.error-overlay, [data-testid="error-boundary"]');
      if ((await errorOverlay.count()) > 0 && (await errorOverlay.isVisible())) {
        return false;
      }

      // Check for main content
      const mainContent = window.locator('#root, main, [role="main"]');
      return (await mainContent.count()) > 0;
    } catch {
      return false;
    }
  },
};

/**
 * Extended Playwright test with Electron fixtures
 *
 * This provides `electronApp` and `mainWindow` fixtures that are
 * automatically set up before each test and cleaned up after.
 *
 * @example
 * ```typescript
 * import { test, expect } from '../fixtures/electron-app.fixture';
 *
 * test('should navigate to contacts', async ({ mainWindow }) => {
 *   await mainWindow.locator('[data-testid="sidebar-expanded-nav-link-contacts"]').click();
 *   await expect(mainWindow.locator('h1:has-text("Contacts")')).toBeVisible();
 * });
 * ```
 */
export const test = base.extend<ElectronTestFixtures>({
  // eslint-disable-next-line no-empty-pattern
  electronApp: async ({}, use) => {
    const { electronApp, cleanup } = await electronFixture.launch();

    await use(electronApp);

    await cleanup();
  },

  mainWindow: async ({ electronApp }, use) => {
    const mainWindow = await electronFixture.getMainWindow(electronApp);
    await electronFixture.waitForAppReady(mainWindow);

    await use(mainWindow);
  },
});

/**
 * Re-export expect for convenience
 */
export { expect };

/**
 * Type for test function with Electron fixtures
 */
export type ElectronTest = typeof test;

/**
 * Create a test suite with shared Electron app across all tests
 *
 * Use this when you want to share the same app instance across multiple
 * tests for performance (but with less isolation).
 *
 * @example
 * ```typescript
 * import { createSharedAppSuite } from '../fixtures/electron-app.fixture';
 *
 * const { test, getWindow, getApp } = createSharedAppSuite();
 *
 * test.describe('My suite', () => {
 *   test('test 1', async () => {
 *     const window = getWindow();
 *     // ...
 *   });
 * });
 * ```
 */
export function createSharedAppSuite(options: LaunchOptions = {}) {
  let electronApp: ElectronApplication | null = null;
  let mainWindow: Page | null = null;

  const suite = {
    test: base,

    getApp: () => {
      if (!electronApp) {
        throw new Error('App not launched. Call setup in beforeAll.');
      }
      return electronApp;
    },

    getWindow: () => {
      if (!mainWindow) {
        throw new Error('Window not available. Call setup in beforeAll.');
      }
      return mainWindow;
    },

    setup: async () => {
      const context = await electronFixture.launch(options);
      electronApp = context.electronApp;
      mainWindow = context.mainWindow;
      return context;
    },

    teardown: async () => {
      if (electronApp) {
        await electronApp.close();
        electronApp = null;
        mainWindow = null;
      }
    },

    resetState: async () => {
      if (mainWindow) {
        await electronFixture.resetAppState(mainWindow);
      }
    },
  };

  return suite;
}

/**
 * Convenience export for tests that just need the launch function
 */
export const launchElectronApp = electronFixture.launch;
export const getMainWindow = electronFixture.getMainWindow;
export const waitForAppReady = electronFixture.waitForAppReady;
export const resetAppState = electronFixture.resetAppState;
