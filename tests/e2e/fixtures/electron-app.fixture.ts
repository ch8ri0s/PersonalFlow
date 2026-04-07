/**
 * Electron Application Fixture for Playwright E2E Tests
 *
 * Provides:
 * - electronApp: ElectronApplication instance
 * - mainWindow: Main renderer Page (excludes DevTools)
 * - consoleMonitor: ConsoleMonitor attached to mainWindow
 * - networkMonitor: NetworkMonitor attached to mainWindow
 * - logCapture: LogCapture attached to electronApp process
 *
 * Usage:
 *   import { test, expect } from '../fixtures/electron-app.fixture';
 *
 *   test('my test', async ({ mainWindow, consoleMonitor }) => {
 *     // ...
 *     consoleMonitor.assertNoErrors();
 *   });
 */

import {
  test as base,
  _electron as electron,
  Page,
  ElectronApplication,
  expect,
} from '@playwright/test';
import * as path from 'path';
import { ConsoleMonitor } from '../helpers/console-monitor';
import { NetworkMonitor } from '../helpers/network-monitor';
import { LogCapture } from '../helpers/log-capture';

const PROJECT_ROOT = process.cwd();
const ELECTRON_MAIN = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');

// ─── Launch helpers ───────────────────────────────────────────────

export interface LaunchOptions {
  env?: Record<string, string>;
  timeout?: number;
  disableAI?: boolean;
  args?: string[];
}

/**
 * Get the main application window, skipping DevTools.
 */
async function getMainWindow(
  app: ElectronApplication,
  timeout = 30_000
): Promise<Page> {
  // Wait for at least one window
  if (app.windows().length === 0) {
    await app.waitForEvent('window', { timeout });
  }

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const win of app.windows()) {
      try {
        const url = win.url();
        if (url.includes('devtools://')) continue;
        if (
          url.includes('localhost') ||
          url.includes('file://') ||
          (await win.title()).includes('PersonalFlow')
        ) {
          return win;
        }
      } catch {
        // window not ready
      }
    }

    // Fallback: first non-DevTools window
    const nonDT = app.windows().filter((w) => {
      try {
        return !w.url().includes('devtools://');
      } catch {
        return true;
      }
    });
    if (nonDT.length > 0) return nonDT[0];

    await new Promise((r) => setTimeout(r, 500));
  }

  // Last resort
  return app.firstWindow();
}

/**
 * Wait for the application to be fully loaded and ready.
 */
async function waitForAppReady(window: Page, timeout = 20_000): Promise<void> {
  await window.waitForLoadState('domcontentloaded');

  // Wait for sidebar to render (correct data-testid selectors)
  await window
    .locator(
      '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
    )
    .first()
    .waitFor({ timeout });

  // Ensure React root is not empty
  await window.locator('#root:not(:empty)').waitFor({ timeout: 5000 });
}

/**
 * Bypass onboarding if the app is showing the welcome/onboarding screen.
 */
async function bypassOnboarding(window: Page): Promise<void> {
  const url = window.url();
  if (url.includes('/welcome') || url.includes('/onboarding')) {
    // Use the IPC exposed on window.kg to mark onboarding complete
    await window.evaluate(async () => {
      const kg = (window as any).kg;
      if (kg?.user?.updateOnboarding) {
        await kg.user.updateOnboarding(2, true);
      }
    });
    // Navigate to dashboard
    await window.evaluate(() => {
      (globalThis as any).location.hash = '#/dashboard';
    });
    // Wait for app to settle
    await window
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first()
      .waitFor({ timeout: 15_000 });
  }
}

/**
 * Launch the Electron app manually (for scripts, not Playwright fixtures).
 */
export const electronFixture = {
  async launch(options: LaunchOptions = {}) {
    const { env = {}, timeout = 30_000, disableAI = true, args = [] } = options;

    const launchEnv: Record<string, string> = {
      ...(process.env as Record<string, string>),
      NODE_ENV: 'test',
      TESTING: 'true',
      ...(disableAI ? { DISABLE_AI_SERVICES: 'true' } : {}),
      ...env,
    };

    const app = await electron.launch({
      args: [ELECTRON_MAIN, ...args],
      env: launchEnv,
      timeout,
    });

    const logCapture = new LogCapture(app);
    const mainWindow = await getMainWindow(app, timeout);
    const consoleMonitor = new ConsoleMonitor(mainWindow);
    const networkMonitor = new NetworkMonitor(mainWindow);

    await waitForAppReady(mainWindow);
    await bypassOnboarding(mainWindow);

    return {
      electronApp: app,
      mainWindow,
      consoleMonitor,
      networkMonitor,
      logCapture,
      cleanup: async () => {
        try {
          await app.close();
        } catch {
          // already closed
        }
      },
    };
  },
};

// ─── Playwright test fixtures ─────────────────────────────────────

interface E2EFixtures {
  electronApp: ElectronApplication;
  mainWindow: Page;
  consoleMonitor: ConsoleMonitor;
  networkMonitor: NetworkMonitor;
  logCapture: LogCapture;
}

export const test = base.extend<E2EFixtures>({
  // eslint-disable-next-line no-empty-pattern
  electronApp: async ({}, use) => {
    const fixtureEnv: Record<string, string> = {
      ...(process.env as Record<string, string>),
      NODE_ENV: 'test',
      TESTING: 'true',
      DISABLE_AI_SERVICES: 'true',
    };

    const app = await electron.launch({
      args: [ELECTRON_MAIN],
      env: fixtureEnv,
      timeout: 30_000,
    });

    await use(app);

    try {
      await app.close();
    } catch {
      // already closed
    }
  },

  mainWindow: async ({ electronApp }, use) => {
    const window = await getMainWindow(electronApp);
    await waitForAppReady(window);
    await bypassOnboarding(window);

    await use(window);
  },

  logCapture: async ({ electronApp }, use) => {
    const capture = new LogCapture(electronApp);
    await use(capture);
  },

  consoleMonitor: async ({ mainWindow }, use) => {
    const monitor = new ConsoleMonitor(mainWindow);
    await use(monitor);
  },

  networkMonitor: async ({ mainWindow }, use) => {
    const monitor = new NetworkMonitor(mainWindow);
    await use(monitor);
  },
});

export { expect };
