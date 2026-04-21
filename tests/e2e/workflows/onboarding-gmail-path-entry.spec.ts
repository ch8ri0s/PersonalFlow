/**
 * Onboarding Gmail Path Entry Tests
 *
 * Verifies that clicking the Gmail onboarding option on the Welcome screen
 * renders the GmailOnboarding explanation step with the OAuth CTA, and that
 * the user can back out cleanly, returning to the Welcome screen with
 * onboarding state unchanged (isCompleted: false).
 *
 * IMPORTANT: The actual OAuth flow (opening the system browser / hitting
 * Google endpoints) is NOT exercised here. We assert the entry screen renders
 * and then use the "Back to Welcome" button to decline.
 *
 * Selectors (all verified against the pre-built dist):
 *  - Welcome screen indicator:     data-testid="language-selector"  (unique to Welcome page)
 *  - Gmail path button:            getByRole('button', { name: /Connect Gmail/i })
 *  - Gmail onboarding root:        data-testid="gmail-onboarding"
 *  - Gmail explanation step:       data-testid="gmail-onboarding-explanation"
 *  - OAuth CTA button:             data-testid="gmail-connect-button"
 *  - Back to Welcome button:       aria-label="Back to Welcome"
 */
import { test, expect } from '../fixtures/electron-app.fixture';

test(
  'Gmail onboarding entry renders OAuth CTA and returns cleanly when declined @regression @workflows @onboarding @gmail',
  async ({ mainWindow }) => {
    // ── Block any OAuth navigation before interacting with the UI ──────────
    await mainWindow.route('**/oauth2/**', (route) => route.abort());
    await mainWindow.route('**/accounts.google.com/**', (route) =>
      route.abort()
    );

    // ── Reset onboarding state so Welcome screen renders ───────────────────
    // The mainWindow fixture has already bypassed onboarding (step=2, done=true).
    // Reset the DB and the localStorage cache, then hard-reload so the
    // module-level in-memory cache is cleared too.
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });

    // ── Assert Welcome screen is visible ───────────────────────────────────
    // The language-selector button is unique to the Welcome page (not present
    // in AppLayout) and is the most reliable render indicator. Same pattern as
    // onboarding-welcome-screen.spec.ts.
    const languageSelector = mainWindow.locator(
      '[data-testid="language-selector"]'
    );
    await expect(languageSelector).toBeVisible({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    // ── Click the Gmail path option ────────────────────────────────────────
    // The Gmail button uses aria-label={t('onboarding.welcome.gmailPath.title')}
    // which resolves to "Connect Gmail" in English.
    const gmailPathButton = mainWindow.getByRole('button', {
      name: /Connect Gmail/i,
    });
    await expect(gmailPathButton).toBeVisible({ timeout: 5_000 });
    await gmailPathButton.click();

    // ── Assert GmailOnboarding screen renders on the explanation step ──────
    const gmailOnboarding = mainWindow.locator(
      '[data-testid="gmail-onboarding"]'
    );
    await expect(gmailOnboarding).toBeVisible({ timeout: 10_000 });

    const explanationStep = mainWindow.locator(
      '[data-testid="gmail-onboarding-explanation"]'
    );
    await expect(explanationStep).toBeVisible({ timeout: 5_000 });

    // ── Assert the OAuth CTA button is visible ─────────────────────────────
    // Do NOT click it — that would open the system browser and hit Google.
    const oauthCta = mainWindow.locator('[data-testid="gmail-connect-button"]');
    await expect(oauthCta).toBeVisible();
    await expect(oauthCta).toBeEnabled();

    // ── Decline: click "Back to Welcome" ──────────────────────────────────
    // The back button has aria-label={t('onboarding.gmail.backToWelcome')}
    // which resolves to "Back to Welcome" in English.
    const backButton = mainWindow.getByRole('button', {
      name: /Back to Welcome/i,
    });
    await expect(backButton).toBeVisible({ timeout: 5_000 });
    await backButton.click();

    // ── Assert Welcome screen is visible again ────────────────────────────
    await mainWindow.waitForURL(/\/welcome/, { timeout: 10_000 });
    await expect(languageSelector).toBeVisible({ timeout: 5_000 });

    // ── Assert onboarding state is unchanged (not completed) ─────────────
    // getOnboarding returns ServiceResult<{ completed: boolean; step: number }>
    const status = await mainWindow.evaluate(async () =>
      globalThis.kg.user.getOnboarding()
    );
    expect(status.data?.completed).toBe(false);
  }
);
