/**
 * Manual Onboarding Path Tests
 *
 * Verifies that the Manual onboarding path can be reached and completed
 * without triggering any OAuth or external authentication flows.
 *
 * Flow under test:
 *   Welcome screen → "Create a contact" way in → ManualOnboarding form
 *   → click "Skip for now" (short escape path) → main app shell visible
 *
 * The skip path exercises the complete "manual onboarding path" entry without
 * requiring a backend contact creation call (which is covered separately by
 * contact-create.spec.ts). Using skip also keeps wall time under 15 s.
 *
 * Anti-OAuth assertion: no requests to OAuth hosts (accounts.google.com,
 * www.linkedin.com/oauth) are made during the entire test.
 *
 * Note: The mainWindow fixture bypasses onboarding (step=2, done=true).
 * We reset via IPC + localStorage clear + hard reload to force the Welcome
 * screen, following the same pattern as onboarding-welcome-screen.spec.ts.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

test.describe('Onboarding manual path @regression @workflows @onboarding @manual', () => {
  test('manual onboarding path completes without triggering OAuth or external auth', async ({
    mainWindow,
  }) => {
    // ── Anti-OAuth monitor ──────────────────────────────────────────────
    const oauthHosts = ['accounts.google.com', 'www.linkedin.com/oauth'];
    const oauthRequests: string[] = [];

    mainWindow.on('request', (req) => {
      const url = req.url();
      if (oauthHosts.some((host) => url.includes(host))) {
        oauthRequests.push(url);
      }
    });

    // ── Reset onboarding state ──────────────────────────────────────────
    // 1. Reset DB via IPC (step=0, done=false)
    // 2. Clear localStorage cache — useOnboarding reads it before IPC resolves
    // 3. Hard-reload to clear the module-level in-memory cache
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });

    // ── Assert Welcome screen is visible ───────────────────────────────
    const languageSelector = mainWindow.locator(
      '[data-testid="language-selector"]'
    );
    await expect(languageSelector).toBeVisible({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    // ── Activate the "Create a contact" way in (Story 93.3) ────────────
    // Until Story 93.6 it opens the existing manual form.
    const manualPathButton = mainWindow.getByRole('button', {
      name: 'Create a contact',
    });
    await expect(manualPathButton).toBeVisible();
    await manualPathButton.click();

    // ── Assert navigation to ManualOnboarding ──────────────────────────
    await expect(mainWindow).toHaveURL(/\/onboarding\/manual/, {
      timeout: 10_000,
    });

    // ── Assert the manual onboarding form is rendered ──────────────────
    // The first name input (required field) must be visible.
    const firstNameInput = mainWindow.locator('#onboarding-firstName');
    await expect(firstNameInput).toBeVisible({ timeout: 5_000 });

    // ── Use the "Skip for now" escape path ─────────────────────────────
    // Clicking Skip calls completeOnboarding() + navigate('/dashboard').
    // This is the shortest valid path through the manual onboarding screen
    // that confirms the flow is reachable and exits without external auth.
    const skipButton = mainWindow.getByRole('button', {
      name: /Skip for now/i,
    });
    await expect(skipButton).toBeVisible();
    await skipButton.click();

    // ── Assert main app shell is rendered (onboarding is done) ─────────
    // completeOnboarding() is called by handleSkip before navigating to
    // /dashboard, so isCompleted becomes true and the sidebar renders.
    const sidebar = mainWindow.locator('[data-testid="sidebar"]');
    await expect(sidebar.first()).toBeVisible({ timeout: 15_000 });

    // ── Assert onboarding completion is persisted in the DB ────────────
    // The sidebar rendering only proves renderer state; the IPC read-back
    // proves completeOnboarding() actually wrote completed=true to SQLite
    // (the pattern the deleted Gmail onboarding e2e specs used).
    const status = await mainWindow.evaluate(async () =>
      globalThis.kg.user.getOnboarding()
    );
    expect(status.data?.completed).toBe(true);

    // ── Assert no OAuth requests were made ─────────────────────────────
    expect(oauthRequests).toHaveLength(0);
  });
});
