/**
 * Fresh (TEST-scoped) Electron fixture — the pre-worker-scope behavior.
 *
 * Every test that imports `test` from here gets its OWN Electron launch with a
 * fresh, isolated userData directory, closed and cleaned up when the test ends.
 * This is the escape hatch for specs that cannot share a recycled app:
 *
 *  - Onboarding specs (`onboarding-*.spec.ts`) drive the welcome/onboarding
 *    flow itself, resetting the onboarding flag to incomplete. The shared
 *    worker fixture deliberately preserves the completed User across resets, so
 *    those specs would corrupt the baseline for every following test.
 *  - Settings / i18n specs mutate global app state (the admin User profile,
 *    locale, AI mode) that the worker reset either preserves (User entity) or
 *    that is cheaper to isolate than to reason about.
 *
 * The API surface (fixtures, `expect`) is identical to
 * `electron-app.fixture.ts`, so switching a spec over is a one-line import
 * change with no body edits.
 *
 * Usage:
 *   import { test, expect } from '../fixtures/fresh-electron-app.fixture';
 */

import {
  test as base,
  Page,
  ElectronApplication,
  expect,
} from '@playwright/test';
import { ConsoleMonitor } from '../helpers/console-monitor';
import { NetworkMonitor } from '../helpers/network-monitor';
import { LogCapture } from '../helpers/log-capture';
import {
  launchElectronApp,
  getMainWindow,
  waitForAppReady,
  bypassOnboarding,
} from './electron-app.fixture';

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
    const { app, cleanup } = await launchElectronApp();
    await use(app);
    await cleanup();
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
