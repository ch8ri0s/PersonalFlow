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

  test('should have the PersonalFLOW window title', async ({ mainWindow }) => {
    // src/renderer/index.html sets <title>PersonalFLOW</title>
    const title = await mainWindow.title();
    expect(title).toContain('PersonalFLOW');
  });
});
