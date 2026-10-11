/**
 * Settings General Tab Tests
 * Verifies the general settings panel content and behavior.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';

test.describe('Settings General @regression @settings', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('general');
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('auto-update toggle persists across a renderer reload', async ({
    mainWindow,
  }) => {
    // GeneralSettingsPanel.tsx renders the auto-update Switch with this
    // exact testid; the setting is persisted via settingsClient.update
    // (useSettings.updateSetting → 'app.autoUpdate').
    const toggle = mainWindow.locator(
      '[data-testid="general-settings-panel-auto-update-switch"]'
    );
    await expect(toggle).toBeVisible();

    const initialChecked = await toggle.getAttribute('aria-checked');
    const flippedChecked = initialChecked === 'true' ? 'false' : 'true';

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', flippedChecked);

    // updateSetting flips the UI optimistically and saves via IPC in the
    // background; the success toast is the observable signal that the
    // write reached the settings service before we tear the renderer down.
    await expect(mainWindow.getByText('Settings saved').first()).toBeVisible({
      timeout: 5000,
    });

    // Persistence = database: the Electron main process and SQLite survive
    // a renderer reload, so a state that survives reload is genuinely
    // stored, not just React state.
    await mainWindow.reload();
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('general');
    await expect(toggle).toHaveAttribute('aria-checked', flippedChecked);

    // Restore the original value so the suite leaves settings untouched.
    await toggle.click();
    await expect(toggle).toHaveAttribute(
      'aria-checked',
      initialChecked ?? 'true'
    );
  });
});
