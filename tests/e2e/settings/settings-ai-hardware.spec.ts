/**
 * Settings — AI Tab: Hardware Profile Card
 *
 * Verifies that the AISettingsPanel wrapper and HardwareProfileCard render
 * correctly when the user navigates to the Settings → AI tab.
 *
 * The card always shows either:
 *   - hardware-run-button  (assessment not yet run)
 *   - hardware-verdict-badge  (assessment already completed)
 *
 * No seeding required — this is a pure render test.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';

test.describe('Settings — AI Hardware Profile Card @regression @settings @ai', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('ai');
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('AI tab renders the hardware section panel', async ({ mainWindow }) => {
    const panel = settingsPage.getPanel('ai');
    await expect(panel).toBeVisible({ timeout: 5000 });
  });

  test('AI settings panel wrapper is visible', async ({ mainWindow }) => {
    const aiPanel = mainWindow.locator('[data-testid="ai-settings-panel"]');
    await expect(aiPanel).toBeVisible({ timeout: 5000 });
  });

  test('hardware card shows either run-button or verdict-badge', async ({
    mainWindow,
  }) => {
    const runButton = mainWindow.locator('[data-testid="hardware-run-button"]');
    const verdictBadge = mainWindow.locator(
      '[data-testid="hardware-verdict-badge"]'
    );

    // Wait for IPC-loaded content to settle
    await mainWindow.waitForTimeout(1000);

    const runButtonVisible = await runButton.isVisible();
    const verdictBadgeVisible = await verdictBadge.isVisible();

    expect(
      runButtonVisible || verdictBadgeVisible,
      'Expected either hardware-run-button or hardware-verdict-badge to be visible'
    ).toBe(true);
  });
});
