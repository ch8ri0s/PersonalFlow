/**
 * Smoke Test: Application Launch
 * Verifies the Electron app starts, renders, and has no critical errors.
 */
import { test, expect } from '../fixtures/electron-app.fixture';

test.describe('App Launch @smoke', () => {
  test('should launch and render the main window', async ({ mainWindow }) => {
    // React root should have content
    const root = mainWindow.locator('#root');
    await expect(root).not.toBeEmpty();
  });

  test('should show the sidebar', async ({ mainWindow }) => {
    const sidebar = mainWindow
      .locator(
        '[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]'
      )
      .first();
    await expect(sidebar).toBeVisible();
  });

  test('should have no console errors on launch', async ({
    consoleMonitor,
  }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/, // Ignore DevTools messages
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
  });

  test('should have no fatal main process errors', async ({ logCapture }) => {
    logCapture.assertNoFatalErrors();
  });

  test('should have a valid window title', async ({ mainWindow }) => {
    const title = await mainWindow.title();
    expect(title).toBeTruthy();
  });
});
