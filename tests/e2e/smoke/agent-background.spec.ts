/**
 * Story 70.6 (D9) — the `src/main/index.ts` wiring of keep-alive, on the dev
 * build with its own userData directory (closes the 70.1 "index.ts wiring
 * untested" DW).
 *
 * - Access off (default): once services are ready the ledger reconciles and
 *   writes the disabled marker, with no descriptor; `app.quit()` removes the
 *   marker.
 * - Turning access on binds the ledger (descriptor written); closing the
 *   main window leaves the process alive with the window hidden; `app.quit()`
 *   runs the quit sequence, which removes the descriptor.
 * - `--background` with access off: the window starts hidden and is shown
 *   once services are up.
 *
 * The ledger does not listen on Windows yet, so this runs on macOS / Linux
 * (CI runs it on Linux).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ElectronApplication } from '@playwright/test';
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { launchElectronApp } from '../fixtures/electron-app.fixture';

/** Mirrors `agentLedgerPathsFor` in src/config/applicationPaths.ts. */
function ledgerPathsFor(userDataDir: string) {
  const directory = path.join(userDataDir, 'agent-ledger');
  return {
    descriptor: path.join(directory, 'descriptor.json'),
    marker: path.join(directory, 'agent-ledger-disabled.json'),
  };
}

async function waitUntil(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 20_000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function userDataOf(app: ElectronApplication): Promise<string> {
  const dir = await app.evaluate(() => process.env.ELECTRON_USER_DATA ?? '');
  expect(dir).not.toBe('');
  return dir;
}

function windowVisibility(app: ElectronApplication): Promise<boolean[]> {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => window.isVisible())
  );
}

/** `app.quit()`, then waits for the process to exit. */
async function quitAndWait(app: ElectronApplication): Promise<void> {
  const exited = new Promise<void>((resolve) =>
    app.process().once('exit', () => resolve())
  );
  // The process may exit before the evaluate returns.
  await app
    .evaluate(({ app: electronApp }) => {
      electronApp.quit();
    })
    .catch(() => undefined);
  await exited;
}

test.describe('Agent access keeps PersonalFLOW alive @smoke', () => {
  test.skip(
    process.platform === 'win32',
    'The agent ledger does not listen on Windows yet'
  );

  test('access off: the marker is written once services are ready, and app.quit removes it', async ({
    electronApp,
    mainWindow,
  }) => {
    const paths = ledgerPathsFor(await userDataOf(electronApp));
    await waitUntil(() => fs.existsSync(paths.marker));
    expect(fs.existsSync(paths.descriptor)).toBe(false);
    // The renderer is up and services answer while the marker is there.
    expect(await mainWindow.evaluate(() => document.title)).toContain(
      'PersonalFLOW'
    );

    await quitAndWait(electronApp);
    expect(fs.existsSync(paths.marker)).toBe(false);
  });

  test('access on: the descriptor appears; closing the window hides it; app.quit removes the descriptor', async ({
    electronApp,
    mainWindow,
  }) => {
    const paths = ledgerPathsFor(await userDataOf(electronApp));
    // Services ready (the access-off reconcile ran), no descriptor yet.
    await waitUntil(() => fs.existsSync(paths.marker));
    expect(fs.existsSync(paths.descriptor)).toBe(false);

    const written = await mainWindow.evaluate(async () => {
      const kg = (window as unknown as { kg: any }).kg;
      return kg.settings.set('mcp_enabled', true);
    });
    expect(written?.success).toBe(true);
    await waitUntil(() => fs.existsSync(paths.descriptor));
    expect(fs.existsSync(paths.marker)).toBe(false);

    await electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
    await waitUntil(async () => {
      const visible = await windowVisibility(electronApp);
      return visible.length === 1 && visible[0] === false;
    });
    expect(electronApp.process().exitCode).toBeNull();
    expect(fs.existsSync(paths.descriptor)).toBe(true);

    await quitAndWait(electronApp);
    expect(fs.existsSync(paths.descriptor)).toBe(false);
  });

  test('--background with access off: the window is shown once services are up', async () => {
    const { app, cleanup } = await launchElectronApp({
      args: ['--background'],
    });
    try {
      const paths = ledgerPathsFor(await userDataOf(app));
      await waitUntil(async () => {
        const visible = await windowVisibility(app);
        return visible.length === 1 && visible[0] === true;
      });
      // Shown after the first reconcile: the access-off marker is there.
      expect(fs.existsSync(paths.marker)).toBe(true);
    } finally {
      await cleanup();
    }
  });
});
