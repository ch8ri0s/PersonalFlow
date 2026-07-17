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
import * as fs from 'fs';
import * as os from 'os';
import { ConsoleMonitor } from '../helpers/console-monitor';
import { NetworkMonitor } from '../helpers/network-monitor';
import { LogCapture } from '../helpers/log-capture';

const PROJECT_ROOT = process.cwd();
const ELECTRON_MAIN = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');

/**
 * Close the Electron app with a hard deadline.
 *
 * On CI (macos-latest), `app.close()` can hang indefinitely when the main
 * process keeps handles open (local HTTP server, timers) and never exits —
 * every test then eats Playwright's full 60s worker-teardown budget, gets
 * marked FAILED by the teardown timeout, and leaves orphan Electron
 * processes behind (visible as "Terminate orphan process" in runner
 * cleanup). This turned the whole e2e suite unfinishable on CI.
 *
 * Give graceful close a short window, then SIGKILL the process so teardown
 * stays bounded and the test's own verdict is preserved.
 */
async function closeAppBounded(
  app: ElectronApplication,
  graceMs = 10_000
): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      app.close(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`app.close() exceeded ${graceMs}ms`)),
          graceMs
        );
      }),
    ]);
  } catch {
    try {
      app.process().kill('SIGKILL');
    } catch {
      // already dead
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Create an isolated userData directory for a single Electron launch.
 * Each E2E test run gets its own directory so tests never touch the
 * user's real PersonalFLOW database or collide with Electron's default
 * `~/Library/Application Support/Electron/` dir (which is shared with
 * any other Electron app running on the machine).
 */
function createIsolatedUserDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-e2e-'));
  return dir;
}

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
async function waitForAppReady(window: Page, timeout = 30_000): Promise<void> {
  await window.waitForLoadState('domcontentloaded');

  // Ensure React root is mounted before we check what view it rendered.
  await window.locator('#root:not(:empty)').waitFor({ timeout });
}

/**
 * Wait for the post-onboarding shell (sidebar) to be visible.
 * Called after bypassOnboarding has navigated past the welcome screen.
 */
async function waitForMainShell(window: Page, timeout = 30_000): Promise<void> {
  await window
    .locator(
      '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"], [data-testid="graph-sidebar-collapsed"], [data-testid="graph-sidebar-expanded"]'
    )
    .first()
    .waitFor({ timeout });
}

/**
 * Bypass onboarding if the app is showing the welcome/onboarding screen.
 *
 * The renderer uses hash routing, so the welcome screen URL looks like
 * `file:///.../dist/index.html#/welcome`. We poll the hash because the
 * app may briefly land on `#/` before redirecting to `#/welcome` for a
 * fresh user database.
 */
async function bypassOnboarding(window: Page): Promise<void> {
  // Give the app a moment to settle on its initial route.
  await window.waitForTimeout(500);

  const url = window.url();
  const isOnboarding =
    url.includes('/welcome') ||
    url.includes('/onboarding') ||
    // Fresh DB with no user → AppRouter sends '/' to welcome.
    url.endsWith('#/') ||
    url.endsWith('index.html');

  if (!isOnboarding) {
    return;
  }

  // Mark onboarding complete via the IPC bridge exposed on window.kg.
  // The auto-provisioned `admin` user already exists at this point —
  // UserService.initializeUserSystem() creates it on first DB init —
  // so updateOnboarding has a valid current user to mutate.
  const ipcResult = await window.evaluate(async () => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.user?.updateOnboarding) {
      return { ok: false, reason: 'window.kg.user.updateOnboarding missing' };
    }
    try {
      const r = await kg.user.updateOnboarding(2, true);
      // Also clear the localStorage onboarding cache so the reload picks up
      // the freshly-updated DB state instead of the stale cached value.
      // The cache was added in perf commit 37477bc8 and bypasses the IPC call
      // on page load when a cached value is present.
      (window as Window).localStorage.removeItem(
        'personalflow:onboarding_status'
      );
      // Epic 30 added a graph view mode persisted in localStorage. E2E page
      // objects navigate via the CLASSIC sidebar, so pin classic mode to keep
      // the post-onboarding shell deterministic (otherwise nav links 404).
      (window as Window).localStorage.setItem('viewMode', 'classic');
      return { ok: true, result: r };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  });
  if (!ipcResult.ok) {
    throw new Error(`bypassOnboarding IPC failed: ${ipcResult.reason}`);
  }

  // The renderer's useOnboarding hook caches status in a module-level
  // variable that survives across React re-renders. Hard-reload the
  // window so the cache is cleared and the next fetch picks up the
  // freshly-updated DB state. This is faster and more reliable than
  // poking at React internals.
  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await window.locator('#root:not(:empty)').waitFor({ timeout: 30_000 });
  await waitForMainShell(window);
}

/**
 * Launch the Electron app manually (for scripts, not Playwright fixtures).
 */
export const electronFixture = {
  async launch(options: LaunchOptions = {}) {
    const { env = {}, timeout = 45_000, disableAI = true, args = [] } = options;

    const userDataDir = createIsolatedUserDataDir();
    const launchEnv: Record<string, string> = {
      ...(process.env as Record<string, string>),
      NODE_ENV: 'test',
      TESTING: 'true',
      // Isolated per-run userData — no collision with the real app, no
      // collision with Electron's shared default dir, no stale state.
      ELECTRON_USER_DATA: userDataDir,
      // Plaintext DB for E2E — avoids SQLCipher key management and the
      // "stale key from a previous run" failure mode entirely.
      DATABASE_ENCRYPTION: 'false',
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
        await closeAppBounded(app);
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true });
        } catch {
          // best-effort cleanup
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
    const userDataDir = createIsolatedUserDataDir();
    const fixtureEnv: Record<string, string> = {
      ...(process.env as Record<string, string>),
      NODE_ENV: 'test',
      TESTING: 'true',
      ELECTRON_USER_DATA: userDataDir,
      DATABASE_ENCRYPTION: 'false',
      DISABLE_AI_SERVICES: 'true',
    };

    const app = await electron.launch({
      args: [ELECTRON_MAIN],
      env: fixtureEnv,
      timeout: 45_000,
    });

    await use(app);

    await closeAppBounded(app);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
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
