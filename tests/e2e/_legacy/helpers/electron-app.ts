/**
 * Electron E2E Test Launch Helpers for PersonalFlow
 *
 * Provides simplified utilities for launching and managing the Electron app
 * in E2E tests. These helpers abstract Playwright's Electron testing APIs
 * and handle PersonalFlow-specific setup/teardown.
 *
 * Features:
 * - Proper Electron app launch using @playwright/test's _electron module
 * - Test environment configuration (NODE_ENV=test)
 * - App readiness detection
 * - Window management (excluding DevTools)
 * - Clean shutdown with error handling
 * - TypeScript types and JSDoc documentation
 *
 * Usage Examples:
 * ```typescript
 * // Basic usage
 * const { app, page } = await launchTestApp();
 * await waitForAppReady(page);
 * // ... test code ...
 * await closeTestApp(app);
 *
 * // With custom options
 * const { app, page } = await launchTestApp({
 *   timeout: 60000,
 *   disableAI: true,
 *   env: { CUSTOM_VAR: 'value' }
 * });
 *
 * // In test hooks
 * test('my test', async () => {
 *   const { app, page } = await launchTestApp();
 *   try {
 *     await waitForAppReady(page);
 *     // test code
 *   } finally {
 *     await closeTestApp(app);
 *   }
 * });
 * ```
 *
 * @see tests/e2e/fixtures/electron-app.fixture.ts - For fixture-based testing
 * @see https://playwright.dev/docs/api/class-electronapplication
 */

import {
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import * as path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
// Tests are always run from project root
const PROJECT_ROOT = cwd();

/**
 * Path to the Electron main entry point (production build)
 */
const ELECTRON_MAIN_PATH = path.join(
  PROJECT_ROOT,
  'dist-electron/main/index.js'
);

/**
 * Default timeout values for various operations
 */
const TIMEOUTS = {
  APP_LAUNCH: 30000, // 30 seconds for app to launch
  WINDOW_READY: 15000, // 15 seconds for window to be ready
  APP_READY: 15000, // 15 seconds for React app to mount
} as const;

/**
 * Configuration options for launching the Electron app
 */
export interface LaunchTestAppOptions {
  /**
   * Additional environment variables to pass to the Electron process
   * @default {}
   */
  env?: Record<string, string>;

  /**
   * Timeout for app launch in milliseconds
   * @default 30000
   */
  timeout?: number;

  /**
   * Whether to disable AI services for faster test execution
   * @default true
   */
  disableAI?: boolean;

  /**
   * Whether to disable Knowledge Graph services
   * @default false
   */
  disableKG?: boolean;

  /**
   * Whether to use production build (dist-electron) or development mode
   * @default 'production'
   */
  mode?: 'production' | 'development';

  /**
   * Custom arguments to pass to Electron
   * @default []
   */
  args?: string[];

  /**
   * Whether to show verbose logging for debugging
   * @default false
   */
  verbose?: boolean;
}

/**
 * Result from launching the Electron app
 */
export interface LaunchTestAppResult {
  /**
   * The Electron application instance
   */
  app: ElectronApplication;

  /**
   * The main application window (excludes DevTools)
   */
  page: Page;
}

/**
 * Default launch options
 */
const DEFAULT_OPTIONS: Required<LaunchTestAppOptions> = {
  env: {},
  timeout: TIMEOUTS.APP_LAUNCH,
  disableAI: true,
  disableKG: false,
  mode: 'production',
  args: [],
  verbose: false,
};

/**
 * Launch the PersonalFlow Electron app for E2E testing
 *
 * This function launches the Electron app, waits for the main window to appear,
 * and returns both the app instance and the main page for testing.
 *
 * The app is configured with test environment variables and optional service
 * disabling for faster test execution.
 *
 * @param options - Configuration options for app launch
 * @returns Promise resolving to app and page instances
 *
 * @throws Error if app fails to launch or main window cannot be found
 *
 * @example
 * ```typescript
 * const { app, page } = await launchTestApp();
 * await waitForAppReady(page);
 * await page.click('[data-testid="contacts-link"]');
 * await closeTestApp(app);
 * ```
 *
 * @example With custom configuration
 * ```typescript
 * const { app, page } = await launchTestApp({
 *   timeout: 60000,
 *   disableAI: false,
 *   env: { DEBUG: 'personalflow:*' },
 *   verbose: true
 * });
 * ```
 */
export async function launchTestApp(
  options: LaunchTestAppOptions = {}
): Promise<LaunchTestAppResult> {
  const config = { ...DEFAULT_OPTIONS, ...options };

  if (config.verbose) {
    console.log('[Electron Helper] Launching PersonalFlow Electron app...');
    console.log('[Electron Helper] Mode:', config.mode);
    console.log('[Electron Helper] Timeout:', config.timeout);
  }

  // Build environment variables for test mode
  const env: Record<string, string> = {
    ...process.env,
    NODE_ENV: 'test',
    TESTING: 'true',
    ...(config.disableAI && { DISABLE_AI_SERVICES: 'true' }),
    ...(config.disableKG && { DISABLE_KNOWLEDGE_GRAPH: 'true' }),
    ...config.env,
  };

  // Determine launch arguments based on mode
  const launchArgs =
    config.mode === 'production'
      ? [ELECTRON_MAIN_PATH, ...config.args]
      : [PROJECT_ROOT, ...config.args];

  if (config.verbose) {
    console.log('[Electron Helper] Launch args:', launchArgs);
  }

  try {
    // Launch Electron app with Playwright
    const app = await electron.launch({
      args: launchArgs,
      env: env as NodeJS.ProcessEnv,
      timeout: config.timeout,
    });

    if (config.verbose) {
      console.log('[Electron Helper] App launched, waiting for main window...');
    }

    // Get the main window (excluding DevTools)
    const page = await getMainWindow(app, config.timeout, config.verbose);

    if (config.verbose) {
      console.log('[Electron Helper] Main window found:', page.url());
    }

    return { app, page };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('[Electron Helper] Failed to launch app:', errorMessage);
    throw new Error(`Failed to launch Electron app: ${errorMessage}`);
  }
}

/**
 * Get the main application window from the Electron app
 *
 * This function finds and returns the main application window, filtering out
 * DevTools windows and other auxiliary windows. It will wait for the window
 * to appear if it doesn't exist yet.
 *
 * @param app - The Electron application instance
 * @param timeout - Maximum time to wait for the window (default: 30s)
 * @param verbose - Whether to show verbose logging (default: false)
 * @returns Promise resolving to the main application Page
 *
 * @throws Error if main window cannot be found within timeout
 *
 * @example
 * ```typescript
 * const app = await electron.launch({ args: ['./app'] });
 * const page = await getMainWindow(app);
 * await page.locator('h1').waitFor();
 * ```
 */
export async function getMainWindow(
  app: ElectronApplication,
  timeout: number = TIMEOUTS.WINDOW_READY,
  verbose: boolean = false
): Promise<Page> {
  if (verbose) {
    console.log('[Electron Helper] Getting main window...');
  }

  // Check if windows already exist
  let windows = app.windows();

  // If no windows yet, wait for the window event
  if (windows.length === 0) {
    if (verbose) {
      console.log(
        '[Electron Helper] No windows found, waiting for window event...'
      );
    }
    await app.waitForEvent('window', { timeout });
    windows = app.windows();
  }

  const maxAttempts = Math.ceil(timeout / 1000);
  let attempts = 0;

  while (attempts < maxAttempts) {
    const currentWindows = app.windows();

    if (verbose && attempts === 0) {
      console.log(`[Electron Helper] Found ${currentWindows.length} window(s)`);
    }

    // Find the main app window (not DevTools)
    for (const window of currentWindows) {
      try {
        const url = window.url();
        const title = await window.title();

        if (verbose && attempts === 0) {
          console.log(`[Electron Helper] Checking window: ${title} (${url})`);
        }

        // Skip DevTools windows
        if (url.includes('devtools://') || title === 'DevTools') {
          if (verbose && attempts === 0) {
            console.log('[Electron Helper] Skipping DevTools window');
          }
          continue;
        }

        // Look for the main app window
        if (
          url.includes('localhost') ||
          url.includes('file://') ||
          title.includes('PersonalFlow')
        ) {
          if (verbose) {
            console.log('[Electron Helper] Found main window:', title);
          }
          return window;
        }
      } catch (error) {
        // Window might not be ready yet, continue
        if (verbose && attempts === 0) {
          console.log('[Electron Helper] Window not ready yet, continuing...');
        }
      }
    }

    // Fallback: use first non-DevTools window
    const nonDevToolsWindows = currentWindows.filter((w) => {
      try {
        return !w.url().includes('devtools://');
      } catch {
        return true; // Include if we can't check URL
      }
    });

    if (nonDevToolsWindows.length > 0) {
      if (verbose) {
        console.log(
          '[Electron Helper] Using first non-DevTools window as fallback'
        );
      }
      return nonDevToolsWindows[0];
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
    attempts++;
  }

  // Last resort fallback
  const window = await app.firstWindow();
  if (window) {
    if (verbose) {
      console.log('[Electron Helper] Using firstWindow() as last resort');
    }
    return window;
  }

  throw new Error(
    'Could not find main application window after ' + timeout + 'ms'
  );
}

/**
 * Wait for the PersonalFlow React app to be fully loaded and ready for interaction
 *
 * This function waits for the DOM to load and then checks for key UI elements
 * that indicate the React app has mounted and is interactive. It tries multiple
 * selectors to accommodate different app states.
 *
 * @param page - The main application window
 * @param timeout - Maximum time to wait for app readiness (default: 15s)
 * @param verbose - Whether to show verbose logging (default: false)
 * @returns Promise that resolves when app is ready
 *
 * @example
 * ```typescript
 * const { app, page } = await launchTestApp();
 * await waitForAppReady(page);
 * // App is now ready for test interactions
 * await page.click('[data-testid="contacts-link"]');
 * ```
 */
export async function waitForAppReady(
  page: Page,
  timeout: number = TIMEOUTS.APP_READY,
  verbose: boolean = false
): Promise<void> {
  if (verbose) {
    console.log('[Electron Helper] Waiting for app to be ready...');
  }

  // Wait for DOM content to load
  await page.waitForLoadState('domcontentloaded');

  if (verbose) {
    console.log('[Electron Helper] DOM loaded, waiting for React to mount...');
  }

  // Wait for React app to mount
  await page.waitForTimeout(1000);

  // Try multiple selectors to detect app readiness
  // Different pages may show different elements first
  const readinessSelectors = [
    '[data-testid="sidebar"]', // Main sidebar
    '.w-16, .w-64, .border-r', // Sidebar classes (collapsed or expanded)
    'text=PersonalFlow', // App title
    'nav a[href="#/contacts"]', // Navigation link
    'nav a[href="#/dashboard"]', // Navigation link
    'main, [role="main"], .main-content-wrapper', // Main content area
    '#root', // React root element
  ];

  const selectorTimeout = timeout / readinessSelectors.length;

  for (const selector of readinessSelectors) {
    try {
      if (verbose) {
        console.log(`[Electron Helper] Trying selector: ${selector}`);
      }

      await page
        .locator(selector)
        .first()
        .waitFor({ timeout: selectorTimeout });

      if (verbose) {
        console.log(`[Electron Helper] Found element: ${selector}`);
      }

      // Additional stability wait to ensure React has fully rendered
      await page.waitForTimeout(500);

      if (verbose) {
        console.log('[Electron Helper] App is ready');
      }

      return;
    } catch {
      // Try next selector
      if (verbose) {
        console.log(
          `[Electron Helper] Selector not found: ${selector}, trying next...`
        );
      }
      continue;
    }
  }

  // If no selector matched, wait a bit more for React to render
  if (verbose) {
    console.log(
      '[Electron Helper] No selectors matched, waiting additional 2s...'
    );
  }
  await page.waitForTimeout(2000);

  if (verbose) {
    console.log('[Electron Helper] App ready (timeout fallback)');
  }
}

/**
 * Close the Electron app cleanly
 *
 * This function attempts to close the Electron app gracefully. If the app
 * is already closed or closing fails, the error is caught and logged rather
 * than thrown.
 *
 * @param app - The Electron application instance to close
 * @param verbose - Whether to show verbose logging (default: false)
 * @returns Promise that resolves when app is closed
 *
 * @example
 * ```typescript
 * const { app, page } = await launchTestApp();
 * try {
 *   // test code
 * } finally {
 *   await closeTestApp(app);
 * }
 * ```
 */
export async function closeTestApp(
  app: ElectronApplication,
  verbose: boolean = false
): Promise<void> {
  try {
    if (verbose) {
      console.log('[Electron Helper] Closing app...');
    }

    await app.close();

    if (verbose) {
      console.log('[Electron Helper] App closed successfully');
    }
  } catch (error) {
    // App might already be closed or closing might fail
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.warn('[Electron Helper] Warning during app close:', errorMessage);
  }
}

/**
 * Reset the application to a clean state for test isolation
 *
 * This helper attempts to navigate to the dashboard, close any open modals,
 * and clear any active search/filters. This is useful for resetting state
 * between tests when sharing an app instance.
 *
 * Note: For true test isolation, consider using separate test databases
 * and launching a fresh app for each test.
 *
 * @param page - The main application window
 * @param verbose - Whether to show verbose logging (default: false)
 * @returns Promise that resolves when reset is complete
 *
 * @example
 * ```typescript
 * test.afterEach(async ({ page }) => {
 *   await resetAppState(page);
 * });
 * ```
 */
export async function resetAppState(
  page: Page,
  verbose: boolean = false
): Promise<void> {
  if (verbose) {
    console.log('[Electron Helper] Resetting app state...');
  }

  try {
    // Navigate to dashboard (neutral state)
    const dashboardLink = page.locator(
      '[data-testid="sidebar-expanded-nav-link-dashboard"]'
    );
    if ((await dashboardLink.count()) > 0) {
      if (verbose) {
        console.log('[Electron Helper] Navigating to dashboard...');
      }
      await dashboardLink.click();
      await page.waitForTimeout(500);
    }

    // Close any open modals by pressing Escape
    const modals = page.locator('[role="dialog"]');
    if ((await modals.count()) > 0) {
      if (verbose) {
        console.log('[Electron Helper] Closing open modals...');
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }

    // Clear any active search
    const searchInput = page.locator('input[type="search"]');
    if ((await searchInput.count()) > 0 && (await searchInput.isVisible())) {
      if (verbose) {
        console.log('[Electron Helper] Clearing search input...');
      }
      await searchInput.clear();
    }

    if (verbose) {
      console.log('[Electron Helper] App state reset complete');
    }
  } catch (error) {
    // State reset is best-effort
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.warn(
      '[Electron Helper] Could not fully reset app state:',
      errorMessage
    );
  }
}

/**
 * Check if the app is in a healthy state
 *
 * This helper checks for error overlays or missing content that might indicate
 * the app crashed or is in an unhealthy state.
 *
 * @param page - The main application window
 * @returns Promise resolving to true if app appears healthy
 *
 * @example
 * ```typescript
 * const { app, page } = await launchTestApp();
 * await waitForAppReady(page);
 *
 * if (!(await isAppHealthy(page))) {
 *   throw new Error('App is in unhealthy state');
 * }
 * ```
 */
export async function isAppHealthy(page: Page): Promise<boolean> {
  try {
    // Check for error overlay or error boundary
    const errorOverlay = page.locator(
      '.error-overlay, [data-testid="error-boundary"]'
    );
    if ((await errorOverlay.count()) > 0 && (await errorOverlay.isVisible())) {
      return false;
    }

    // Check for main content
    const mainContent = page.locator('#root, main, [role="main"]');
    return (await mainContent.count()) > 0;
  } catch {
    return false;
  }
}

/**
 * Take a screenshot for debugging purposes
 *
 * Screenshots are saved to tests/e2e-results/ with the specified name.
 *
 * @param page - The main application window
 * @param name - Name for the screenshot file (without extension)
 * @returns Promise resolving to the path of the saved screenshot
 *
 * @example
 * ```typescript
 * try {
 *   await page.click('[data-testid="submit"]');
 * } catch (error) {
 *   await takeDebugScreenshot(page, 'submit-error');
 *   throw error;
 * }
 * ```
 */
export async function takeDebugScreenshot(
  page: Page,
  name: string
): Promise<string> {
  const screenshotPath = path.join(
    PROJECT_ROOT,
    'tests/e2e-results/',
    `debug-${name}.png`
  );
  await page.screenshot({ path: screenshotPath });
  console.log('[Electron Helper] Screenshot saved:', screenshotPath);
  return screenshotPath;
}

/**
 * Execute JavaScript in the Electron main process
 *
 * This allows you to interact with the main process directly, useful for
 * testing IPC handlers or getting app metadata.
 *
 * @param app - The Electron application instance
 * @param fn - Function to execute in the main process
 * @returns Promise resolving to the function's return value
 *
 * @example
 * ```typescript
 * const appPath = await evaluateInMainProcess(app, () => {
 *   const { app } = require('electron');
 *   return app.getAppPath();
 * });
 * console.log('App path:', appPath);
 * ```
 */
export async function evaluateInMainProcess<T>(
  app: ElectronApplication,
  fn: () => T | Promise<T>
): Promise<T> {
  return app.evaluate(fn);
}

/**
 * Type guard to check if a value is an ElectronApplication
 *
 * @param value - Value to check
 * @returns True if value is an ElectronApplication
 */
export function isElectronApplication(
  value: unknown
): value is ElectronApplication {
  return (
    typeof value === 'object' &&
    value !== null &&
    'close' in value &&
    'windows' in value &&
    'evaluate' in value
  );
}

/**
 * Type guard to check if a value is a Playwright Page
 *
 * @param value - Value to check
 * @returns True if value is a Page
 */
export function isPage(value: unknown): value is Page {
  return (
    typeof value === 'object' &&
    value !== null &&
    'goto' in value &&
    'locator' in value &&
    'evaluate' in value
  );
}
