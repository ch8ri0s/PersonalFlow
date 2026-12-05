/**
 * Electron Application Fixture for Playwright E2E Tests (WORKER-scoped)
 *
 * Provides:
 * - electronApp: ElectronApplication instance (launched ONCE per worker)
 * - mainWindow: Main renderer Page (excludes DevTools)
 * - consoleMonitor: ConsoleMonitor attached to mainWindow
 * - networkMonitor: NetworkMonitor attached to mainWindow
 * - logCapture: LogCapture attached to electronApp process
 *
 * ── Isolation model ──────────────────────────────────────────────
 * `electronApp` / `mainWindow` (and the three monitors) are WORKER-scoped:
 * the Electron process is launched a single time per Playwright worker and
 * reused across every test. Between tests an auto per-test fixture (`resetState`)
 * restores a pristine baseline WITHOUT relaunching:
 *   1. wipes the database via the test-only `kg:system:resetTestState` IPC
 *      channel (preserves the admin User + its onboarding-completed flag);
 *   2. clears renderer persistence (localStorage), pins classic view mode, and
 *      routes back to the dashboard root;
 *   3. reloads the renderer so React Query / module caches are dropped;
 *   4. clears the shared console/network/log monitors so each test only sees
 *      its own output.
 *
 * This removes ~1 full Electron launch (~5-8s in CI) per test. Onboarding runs
 * ONCE per worker (in the `mainWindow` setup below), not per test.
 *
 * Specs that genuinely need a pristine, never-bypassed app (the onboarding flow
 * specs, and settings/i18n specs that mutate global app state) must import the
 * test-scoped `test` from `./fresh-electron-app.fixture` instead.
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
export async function closeAppBounded(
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
export function createIsolatedUserDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-e2e-'));
  return dir;
}

// ─── Launch helpers ───────────────────────────────────────────────

export interface LaunchOptions {
  env?: Record<string, string>;
  timeout?: number;
  disableAI?: boolean;
  args?: string[];
  /**
   * Set `window.__E2E__ = true` before app scripts run (default `true`), so
   * the first-run rail hint never appears. Only the hint's own AC spec turns
   * it off (Story 87.11).
   */
  e2eFlag?: boolean;
}

/**
 * Standard E2E launch environment: isolated userData, plaintext DB, AI off,
 * and `NODE_ENV=test` / `TESTING=true` (which also enables the test-only
 * `kg:system:resetTestState` handler used to recycle the app between tests).
 */
function buildLaunchEnv(
  userDataDir: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    ...(process.env as Record<string, string>),
    NODE_ENV: 'test',
    TESTING: 'true',
    ELECTRON_USER_DATA: userDataDir,
    DATABASE_ENCRYPTION: 'false',
    DISABLE_AI_SERVICES: 'true',
    ...extra,
  };
}

/**
 * Get the main application window, skipping DevTools.
 */
export async function getMainWindow(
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
export async function waitForAppReady(
  window: Page,
  timeout = 30_000
): Promise<void> {
  await window.waitForLoadState('domcontentloaded');

  // Ensure React root is mounted before we check what view it rendered.
  await window.locator('#root:not(:empty)').waitFor({ timeout });
}

/**
 * Wait for the post-onboarding shell (sidebar) to be visible.
 * Called after bypassOnboarding has navigated past the welcome screen.
 */
export async function waitForMainShell(
  window: Page,
  timeout = 30_000
): Promise<void> {
  // Story 87.2: one stable root id in Classic and Graph mode, any state.
  await window.locator('[data-testid="sidebar"]').first().waitFor({ timeout });
}

/**
 * Bypass onboarding if the app is showing the welcome/onboarding screen.
 *
 * The renderer uses hash routing, so the welcome screen URL looks like
 * `file:///.../dist/index.html#/welcome`. We poll the hash because the
 * app may briefly land on `#/` before redirecting to `#/welcome` for a
 * fresh user database.
 */
export async function bypassOnboarding(window: Page): Promise<void> {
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
      // `window` here is the OUTER Playwright Page const (shadowing), so TS
      // needs the double cast to reach the real DOM Window inside evaluate.
      (window as unknown as Window).localStorage.removeItem(
        'personalflow:onboarding_status'
      );
      // Epic 30 added a graph view mode persisted in localStorage. E2E page
      // objects navigate via the CLASSIC sidebar, so pin classic mode to keep
      // the post-onboarding shell deterministic (otherwise nav links 404).
      (window as unknown as Window).localStorage.setItem('viewMode', 'classic');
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
 * Reset the shared (worker-scoped) app back to a pristine baseline between
 * tests, without relaunching Electron:
 *   1. Wipe the DB via the test-only `kg:system:resetTestState` IPC channel
 *      (the admin User + onboarding flag are preserved, so no re-onboarding).
 *   2. Clear renderer persistence, pin classic view mode, route to dashboard.
 *   3. Reload so React Query / module-level caches are dropped.
 */
export async function resetAppState(window: Page): Promise<void> {
  const res = await window.evaluate(async () => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.resetTestState) {
      return { ok: false, reason: 'window.kg.resetTestState missing' };
    }
    try {
      const r = await kg.resetTestState();
      if (r?.success === false) {
        return { ok: false, reason: r.error ?? 'resetTestState failed' };
      }
      // Drop all renderer persistence, then re-establish the two keys the
      // post-onboarding shell relies on. The DB still has a completed User,
      // so clearing the onboarding cache is safe — the reload re-derives it.
      globalThis.localStorage.clear();
      globalThis.localStorage.setItem('viewMode', 'classic');
      // Start every test from the dashboard root regardless of where the
      // previous test navigated (hash routing otherwise survives the reload).
      globalThis.location.hash = '#/';
      return { ok: true, reason: undefined as string | undefined };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  });
  if (!res.ok) {
    throw new Error(`resetAppState failed: ${res.reason}`);
  }

  await window.reload();
  await window.waitForLoadState('domcontentloaded');
  await window.locator('#root:not(:empty)').waitFor({ timeout: 30_000 });
  await waitForMainShell(window);
}

/**
 * Story 87.11: mark the renderer as an e2e session before any app script
 * runs, so the first-run rail hint never appears. No preload or
 * main-process flag exists.
 *
 * The script is registered twice. The context script covers windows opened
 * later, but Playwright only installs a context script on pages that have
 * finished initialising (`BrowserContext.doAddInitScript` iterates
 * `this.pages()`). The main window is created during `electron.launch`, and
 * when its initialisation has already read the (empty) script list but has
 * not yet joined `pages()`, it gets the script from neither path. It then
 * stays unflagged through every later reload. The page script, added once
 * the window is known, closes that gap. `electron.launch` resolves once the
 * app starts, so the first document may already have loaded without either
 * script: reload that window once unless the flag is already set.
 */
export async function setE2EFlag(
  app: ElectronApplication,
  timeout = 45_000
): Promise<void> {
  const flagScript = (): void => {
    (globalThis as unknown as { __E2E__?: boolean }).__E2E__ = true;
  };
  await app.context().addInitScript(flagScript);
  const window = await getMainWindow(app, timeout);
  await window.addInitScript(flagScript);
  await window.waitForLoadState('domcontentloaded');
  const flagged = await window.evaluate(
    () => (globalThis as unknown as { __E2E__?: boolean }).__E2E__ === true
  );
  if (!flagged) {
    await window.reload();
    await window.waitForLoadState('domcontentloaded');
  }
}

/**
 * Launch the Electron app with an isolated userData dir and the standard E2E
 * environment. Returns the app plus a cleanup that closes it and removes the
 * temp dir. Shared by the worker fixture, the fresh (test-scoped) fixture, and
 * the manual `electronFixture.launch` helper.
 */
export async function launchElectronApp(options: LaunchOptions = {}): Promise<{
  app: ElectronApplication;
  userDataDir: string;
  cleanup: () => Promise<void>;
}> {
  const { env = {}, timeout = 45_000, args = [], e2eFlag = true } = options;
  const userDataDir = createIsolatedUserDataDir();
  // Linux CI runners (xvfb, no GPU):
  // - can't start Chromium's sandbox: the npm-installed chrome-sandbox helper
  //   isn't root-owned setuid, and Ubuntu 24.04's AppArmor blocks the
  //   unprivileged-userns fallback;
  // - have no hardware WebGL, which the Sigma graph needs. Chromium only falls
  //   back to software (SwiftShader) WebGL when explicitly allowed.
  // macOS and local runs keep the defaults.
  const linuxCiArgs =
    process.platform === 'linux' && process.env.CI
      ? [
          '--no-sandbox',
          '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader',
        ]
      : [];
  const app = await electron.launch({
    args: [...linuxCiArgs, ELECTRON_MAIN, ...args],
    env: buildLaunchEnv(userDataDir, env),
    timeout,
  });
  if (e2eFlag) await setE2EFlag(app, timeout);
  return {
    app,
    userDataDir,
    cleanup: async () => {
      await closeAppBounded(app);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // best-effort cleanup
      }
    },
  };
}

/**
 * Launch the Electron app manually (for scripts, not Playwright fixtures).
 */
export const electronFixture = {
  async launch(options: LaunchOptions = {}) {
    const { app, cleanup } = await launchElectronApp(options);

    const logCapture = new LogCapture(app);
    const mainWindow = await getMainWindow(app, options.timeout ?? 45_000);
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
        await cleanup();
      },
    };
  },
};

// ─── Playwright test fixtures (WORKER-scoped) ─────────────────────

export interface E2EWorkerFixtures {
  electronApp: ElectronApplication;
  mainWindow: Page;
  consoleMonitor: ConsoleMonitor;
  networkMonitor: NetworkMonitor;
  logCapture: LogCapture;
}

interface E2ETestFixtures {
  /** Auto per-test fixture: resets the shared app to a clean baseline. */
  resetState: void;
}

export const test = base.extend<E2ETestFixtures, E2EWorkerFixtures>({
  electronApp: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const { app, cleanup } = await launchElectronApp();
      await use(app);
      await cleanup();
    },
    { scope: 'worker' },
  ],

  mainWindow: [
    async ({ electronApp }, use) => {
      const window = await getMainWindow(electronApp);
      await waitForAppReady(window);
      // Onboarding is bypassed ONCE per worker here; per-test resets preserve
      // the completed User so the app never returns to the welcome screen.
      await bypassOnboarding(window);
      await use(window);
    },
    { scope: 'worker' },
  ],

  logCapture: [
    async ({ electronApp }, use) => {
      const capture = new LogCapture(electronApp);
      await use(capture);
    },
    { scope: 'worker' },
  ],

  consoleMonitor: [
    async ({ mainWindow }, use) => {
      const monitor = new ConsoleMonitor(mainWindow);
      await use(monitor);
    },
    { scope: 'worker' },
  ],

  networkMonitor: [
    async ({ mainWindow }, use) => {
      const monitor = new NetworkMonitor(mainWindow);
      await use(monitor);
    },
    { scope: 'worker' },
  ],

  // Auto per-test reset. Runs before every test body: restores a pristine DB +
  // renderer, then clears the shared monitors so each test only observes its
  // own console/network/log output.
  resetState: [
    async ({ mainWindow, consoleMonitor, networkMonitor, logCapture }, use) => {
      await resetAppState(mainWindow);
      consoleMonitor.clear();
      networkMonitor.clear();
      logCapture.clear();
      await use();
    },
    { auto: true },
  ],
});

export { expect };
