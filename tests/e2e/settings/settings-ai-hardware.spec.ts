/**
 * Settings — AI Tab: Hardware Profile Card
 *
 * Verifies that the HardwareProfileCard renders its real content when the
 * user navigates to the Settings → AI tab.
 *
 * The card always shows exactly one of:
 *   - hardware-run-button  (no assessment persisted yet)
 *   - hardware-verdict-badge  (assessment completed)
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

  test('hardware card shows either run-button or verdict-badge', async ({
    mainWindow,
  }) => {
    // Both states are genuinely legal on a fresh fixture: the main process
    // kicks off a background first-launch hardware check on boot
    // (serviceManager.applyHardwareProfile, Phase 5.6) which persists a
    // profile when it completes. Depending on how fast that background
    // assessment finishes relative to this test, the card renders either
    // the run button (no profile yet) or the verdict badge (profile
    // persisted) — never both (NoProfileView vs HardwareDetails are
    // mutually exclusive branches in HardwareProfileCard.tsx). Use an
    // auto-waiting .or() locator instead of the old fixed sleep +
    // zero-wait isVisible() OR.
    const runButton = mainWindow.locator('[data-testid="hardware-run-button"]');
    const verdictBadge = mainWindow.locator(
      '[data-testid="hardware-verdict-badge"]'
    );

    await expect(runButton.or(verdictBadge)).toBeVisible({ timeout: 10000 });
  });
});
