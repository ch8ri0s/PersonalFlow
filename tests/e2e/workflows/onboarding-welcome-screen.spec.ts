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

  test('welcome renders as step 1 of 3 in the onboarding frame and Skip goes to step 2 (Story 93.1)', async ({
    mainWindow,
  }) => {
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 15_000 });

    // Outside the shell: one onboarding pane, no sidebar
    await expect(mainWindow.locator('[data-onboarding-pane]')).toHaveCount(1);
    await expect(mainWindow.locator('[data-testid="sidebar"]')).toHaveCount(0);

    const heading = mainWindow.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/^Step 1 of 3:/);
    await expect(heading).toBeFocused();
    await expect(mainWindow).toHaveTitle(/^Step 1 of 3: .+ — PersonalFLOW$/);
    await expect(
      mainWindow.locator('[data-testid="onboarding-privacy"]')
    ).toBeVisible();

    // Entering step 1 records it: a fresh install is now in progress
    await expect
      .poll(async () =>
        mainWindow.evaluate(async () => {
          const result = await globalThis.kg.user.getOnboarding();
          return result.data?.state;
        })
      )
      .toBe('in_progress');

    // Skip on step 1 → step 2, onboarding not completed
    await mainWindow.getByRole('button', { name: 'Skip' }).click();
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, { timeout: 5_000 });
    await expect(heading).toHaveText(/^Step 2 of 3:/);
    await expect(heading).toBeFocused();
    await expect(
      mainWindow.locator('[data-testid="onboarding-privacy"]')
    ).toHaveCount(0);

    // A relaunch resumes at step 2
    await expect
      .poll(async () =>
        mainWindow.evaluate(async () => {
          const result = await globalThis.kg.user.getOnboarding();
          return [result.data?.state, result.data?.step];
        })
      )
      .toEqual(['in_progress', 2]);
    // Relaunch at the root route (HashRouter): only the `/` → resume-step
    // redirect can bring the app back to step 2.
    await mainWindow.evaluate(() => {
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
      globalThis.history.replaceState(null, '', '#/');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/onboarding\/ai/, { timeout: 15_000 });
  });
});
