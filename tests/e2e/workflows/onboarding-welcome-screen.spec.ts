/**
 * Onboarding Welcome Screen Tests
 *
 * Verifies that the Welcome screen renders correctly on first launch,
 * showing all three onboarding path choices (Gmail, LinkedIn, Manual).
 *
 * Note: The default mainWindow fixture bypasses onboarding automatically.
 * This spec uses the mainWindow fixture, resets onboarding state (both
 * the DB via IPC and the localStorage cache), then reloads to force the
 * Welcome screen to appear.
 *
 * Selectors:
 *  - Welcome screen detection: data-testid="language-selector" (visible only
 *    on the Welcome page) + URL containing "/welcome"
 *  - Gmail path:    button[aria-label="Connect Gmail"]
 *  - LinkedIn path: data-testid="welcome-path-linkedin"
 *  - Manual path:   data-testid="welcome-path-manual" (translation was renamed
 *    from "Add Your First Contact" to "Add Contacts Manually"; the testid is
 *    the stable anchor and matches the LinkedIn-path locator strategy)
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

test.describe('Onboarding Welcome screen @regression @workflows @onboarding', () => {
  test('welcome screen renders and offers Gmail, LinkedIn, and Manual onboarding path choices', async ({
    mainWindow,
  }) => {
    // Reset onboarding state so the Welcome screen will render.
    // The mainWindow fixture has already bypassed onboarding (step=2, done=true).
    // We must:
    //   1. Reset the DB via IPC (step=0, done=false)
    //   2. Clear the localStorage cache — useOnboarding stores completed status
    //      in localStorage and reads it back on reload before the IPC call
    //      resolves, which would bypass the DB reset and show the dashboard.
    // Then hard-reload so the module-level in-memory cache is cleared too.
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });

    // Wait for the Welcome screen to render. The language selector button is
    // unique to the Welcome page (not present in the AppShell) and is a reliable
    // indicator that the Welcome screen is active.
    const languageSelector = mainWindow.locator(
      '[data-testid="language-selector"]'
    );
    await expect(languageSelector).toBeVisible({ timeout: 15_000 });

    // Also assert the URL contains /welcome
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    // Assert Gmail path option is visible and enabled.
    const gmailPath = mainWindow.getByRole('button', {
      name: 'Connect Gmail',
    });
    await expect(gmailPath).toBeVisible();
    await expect(gmailPath).not.toHaveAttribute('aria-disabled', 'true');

    // Assert LinkedIn path option is visible and enabled.
    const linkedinPath = mainWindow.locator(
      '[data-testid="welcome-path-linkedin"]'
    );
    await expect(linkedinPath).toBeVisible();
    await expect(linkedinPath).not.toHaveAttribute('aria-disabled', 'true');

    // Assert Manual path option is visible and enabled.
    const manualPath = mainWindow.locator(
      '[data-testid="welcome-path-manual"]'
    );
    await expect(manualPath).toBeVisible();
    await expect(manualPath).not.toHaveAttribute('aria-disabled', 'true');
  });
});
