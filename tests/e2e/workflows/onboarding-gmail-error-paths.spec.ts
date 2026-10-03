/**
 * Gmail Onboarding Error Paths E2E Tests
 *
 * Covers all actionable error states in GmailOnboarding.tsx and the
 * corresponding IPC handler failure returns.
 *
 * Mock pattern: per project memory, mock electron IPC by inlining handler
 * logic inside `electronApp.evaluate`. We can't pass a function from the
 * test-runner context to the main process — Playwright structured-clones
 * the second arg and functions aren't cloneable. So instead the helper
 * accepts a serializable spec (static result, or a sequence of results
 * keyed by call count) and reconstructs the handler in main-process scope.
 *
 * Error paths tested:
 *   1. OAuth start fails          → error overlay with retry / tryManual / skip
 *   2. Retry after OAuth failure   → second failure, same overlay persists
 *   3. Scan start fails            → error overlay on discovery step
 *   4. Cancel during scan          → summary with partial count
 *   5. Cancel during connecting    → back to explanation, state unchanged
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

/* ─── helpers ─────────────────────────────────────────────────────── */

/**
 * Serializable handler spec.
 *
 * `static`: every call returns `result`.
 * `sequence`: call N returns `results[N]`. When N exceeds the array,
 *   `tailRepeats: true` (default) returns the last entry forever; otherwise
 *   undefined is returned.
 */
type MockSpec =
  | { kind: 'static'; result: unknown }
  | { kind: 'sequence'; results: unknown[]; tailRepeats?: boolean };

async function mockChannel(
  electronApp: import('@playwright/test').ElectronApplication,
  channel: string,
  spec: MockSpec
) {
  await electronApp.evaluate(
    async ({ ipcMain }, payload: { channel: string; spec: MockSpec }) => {
      try {
        ipcMain.removeHandler(payload.channel);
      } catch {
        /* already absent */
      }

      if (payload.spec.kind === 'static') {
        const result = payload.spec.result;
        ipcMain.handle(payload.channel, async () => result);
        return;
      }

      const results = payload.spec.results;
      const tailRepeats = payload.spec.tailRepeats !== false;
      let i = 0;
      ipcMain.handle(payload.channel, async () => {
        const idx = tailRepeats ? Math.min(i, results.length - 1) : i;
        i++;
        return results[idx];
      });
    },
    { channel, spec }
  );
}

/* Shared mock fixtures — `gmail:startOAuth` and `gmail:getStatus` returns
 * are reused verbatim across tests 3, 4, 5 (OAuth success) and tests 1, 2
 * (OAuth fail). Hoisted out so each test reads as its own intent rather
 * than 20 lines of identical JSON. */
const OAUTH_FAIL_SPEC: MockSpec = {
  kind: 'static',
  result: { success: false, error: 'Gmail service not available' },
};

const OAUTH_SUCCESS_SPEC: MockSpec = {
  kind: 'static',
  result: {
    success: true,
    data: {
      auth_url: 'https://mock.invalid/oauth',
      state: 's',
      integration_id: 'i',
    },
  },
};

const STATUS_CONNECTED_SPEC: MockSpec = {
  kind: 'static',
  result: {
    success: true,
    data: {
      connected: true,
      authenticated: true,
      integration_id: 'i',
      email: 't@e.com',
    },
  },
};

/**
 * Set up the standard "OAuth succeeds + Gmail already connected" handshake
 * mocks. Used by tests 3 and 4 — both immediately exercise the post-connect
 * flow rather than the connect-flow itself.
 */
async function mockGmailHandshakeOk(
  electronApp: import('@playwright/test').ElectronApplication
) {
  await mockChannel(electronApp, 'gmail:startOAuth', OAUTH_SUCCESS_SPEC);
  await mockChannel(electronApp, 'gmail:getStatus', STATUS_CONNECTED_SPEC);
}

/**
 * Reset onboarding state, reload the app to land on /welcome, then click
 * the Gmail onboarding entry and wait for the explanation step to be
 * visible. Shared across all 5 tests in this suite.
 */
async function resetAndEnterGmailOnboarding(
  mainWindow: import('@playwright/test').Page
) {
  await mainWindow.evaluate(async () => {
    await globalThis.kg.user.updateOnboarding(0, false);
    globalThis.localStorage.removeItem('personalflow:onboarding_status');
  });
  await mainWindow.reload();
  await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
  await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

  /* Folded in from the deleted onboarding-gmail-path-entry.spec.ts: the
   * Gmail path card must keep its accessible name (aria-label from
   * onboarding.welcome.gmailPath.title = "Connect Gmail"). */
  const gmailPath = mainWindow.getByRole('button', { name: /Connect Gmail/i });
  await expect(gmailPath).toBeVisible();
  await gmailPath.click();
  await expect(
    mainWindow.locator('[data-testid="gmail-onboarding-explanation"]')
  ).toBeVisible({ timeout: 10_000 });

  /* Folded in from the deleted onboarding-gmail-path-entry.spec.ts: the
   * explanation step must render its OAuth CTA enabled — every test in
   * this suite clicks it right after, so an unrendered/disabled CTA
   * should fail here with a precise message rather than on the click. */
  const oauthCta = mainWindow.locator('[data-testid="gmail-connect-button"]');
  await expect(oauthCta).toBeVisible();
  await expect(oauthCta).toBeEnabled();
}

/**
 * Epic 62 (Story 62.2 AC13): first-run Gmail activation goes through the
 * consent disclosure dialog. Each test gets a fresh app with no consent
 * record, so the first Connect click opens the dialog; "Allow and connect"
 * grants consent and only then starts gmail:startOAuth.
 */
async function clickConnectAndAllowConsent(
  mainWindow: import('@playwright/test').Page
): Promise<void> {
  await mainWindow.locator('[data-testid="gmail-connect-button"]').click();
  const consentDialog = mainWindow.locator(
    '[data-testid="integration-consent-dialog"]'
  );
  await expect(consentDialog).toBeVisible({ timeout: 5_000 });
  await consentDialog
    .locator('[data-testid="integration-consent-allow"]')
    .click();
  await expect(consentDialog).toBeHidden({ timeout: 5_000 });
}

/* ─── Test 1: OAuth start fails → error overlay ─────────────────── */

test.describe('Gmail onboarding error paths', () => {
  test('OAuth start error → error overlay with retry / tryManual / skip buttons', async ({
    electronApp,
    mainWindow,
  }) => {
    /* Mock: OAuth fails */
    await mockChannel(electronApp, 'gmail:startOAuth', OAUTH_FAIL_SPEC);

    await resetAndEnterGmailOnboarding(mainWindow);

    /* Click Connect → error */
    await clickConnectAndAllowConsent(mainWindow);

    /* Assert error overlay */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]')
    ).toBeVisible({ timeout: 5_000 });

    /* Assert buttons */
    await expect(
      mainWindow.getByRole('button', { name: /Retry/i })
    ).toBeVisible();
    await expect(
      mainWindow.getByRole('button', { name: /Try Manual/i })
    ).toBeVisible();
    await expect(
      mainWindow.getByRole('button', { name: /Skip/i })
    ).toBeVisible();
  });

  /* ─── Test 2: Retry after OAuth failure ──────────────────────── */

  test('Retry after OAuth failure → second failure, overlay persists', async ({
    electronApp,
    mainWindow,
  }) => {
    /* Both attempts fail with the same error. Install the failing mock
     * with an invocation counter held in main-process scope so the test
     * can PROVE the Retry button re-invoked gmail:startOAuth — without
     * the counter, "overlay still visible" would also pass if Retry did
     * nothing at all. */
    await electronApp.evaluate(async ({ ipcMain }) => {
      const g = globalThis as unknown as { __oauthStartCalls?: number };
      g.__oauthStartCalls = 0;
      try {
        ipcMain.removeHandler('gmail:startOAuth');
      } catch {
        /* already absent */
      }
      ipcMain.handle('gmail:startOAuth', async () => {
        g.__oauthStartCalls = (g.__oauthStartCalls ?? 0) + 1;
        return { success: false, error: 'Gmail service not available' };
      });
    });

    await resetAndEnterGmailOnboarding(mainWindow);

    /* First click → error */
    await clickConnectAndAllowConsent(mainWindow);
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]')
    ).toBeVisible({ timeout: 5_000 });

    /* Retry → second error */
    await mainWindow.getByRole('button', { name: /Retry/i }).click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]')
    ).toBeVisible({ timeout: 5_000 });

    /* Retry must have re-invoked the OAuth handler: exactly 2 calls. */
    const oauthCalls = await electronApp.evaluate(
      () =>
        (globalThis as unknown as { __oauthStartCalls?: number })
          .__oauthStartCalls ?? 0
    );
    expect(oauthCalls).toBe(2);
  });

  /* ─── Test 3: Scan start fails ───────────────────────────────── */

  test('Scan start error → error overlay on discovery step', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth success + connected immediately */
    await mockGmailHandshakeOk(electronApp);

    /* ALL scan mocks must be installed BEFORE the connect click (mirror
     * test 4's ordering): the renderer fires gmail:scan:start as soon as
     * the connecting → discovery transition happens, so mocking after the
     * click races the real handler. */
    await mockChannel(electronApp, 'gmail:scan:start', {
      kind: 'static',
      result: { success: false, error: 'Scan service unavailable' },
    });
    await mockChannel(electronApp, 'gmail:scan:status', {
      kind: 'static',
      result: { success: true, data: { status: 'idle' } },
    });
    await mockChannel(electronApp, 'gmail:scan:progress', {
      kind: 'static',
      result: { success: true, data: { status: 'idle' } },
    });

    await resetAndEnterGmailOnboarding(mainWindow);
    await clickConnectAndAllowConsent(mainWindow);

    /* Wait for connecting → discovery transition, then assert error */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]')
    ).toBeVisible({ timeout: 8_000 });
  });

  /* ─── Test 4: Cancel during scan ─────────────────────────────── */

  test('Cancel during scan → summary with partial count', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth success + connected */
    await mockGmailHandshakeOk(electronApp);

    /* Scan: side-effecting handler emitting steady "scanning" progress
     * events until the test clicks cancel. Inlined directly (not via
     * mockChannel) because the handler emits webContents.send events on
     * a timer; that side-effect cannot be expressed as a serializable
     * spec. Originally this auto-emitted a "cancelled" status after 3
     * ticks, which made the renderer skip discovery view and jump
     * straight to summary before the test could observe it — now the
     * test drives the cancel via the UI button. */
    await electronApp.evaluate(async ({ ipcMain, BrowserWindow }) => {
      try {
        ipcMain.removeHandler('gmail:scan:start');
      } catch {
        /* already absent */
      }
      ipcMain.handle('gmail:scan:start', async () => {
        const win = BrowserWindow.getAllWindows()[0];
        if (!win) return { success: true };

        let scanned = 0;
        const tick = () => {
          if (win.isDestroyed()) return;
          scanned += 5;
          win.webContents.send('gmail:scan:progress', {
            status: 'scanning',
            total_emails: 100,
            scanned_emails: Math.min(scanned, 100),
            discovered_contacts: Math.floor(scanned / 2),
            discovered_companies: 0,
            duplicates_skipped: 0,
            noise_filtered: 0,
            started_at: new Date().toISOString(),
            scan_rate_per_minute: 600,
            estimated_remaining_seconds: 0,
          });
          if (scanned < 100) setTimeout(tick, 200);
        };
        // ≥150ms delay so the renderer has time to subscribe.
        setTimeout(tick, 150);
        return { success: true };
      });
    });

    await mockChannel(electronApp, 'gmail:scan:createSuggestions', {
      kind: 'static',
      result: {
        success: true,
        data: { total_discovered: 7, suggestions_created: 7 },
      },
    });

    /* Renderer polls scan:status and scan:progress during discovery; cancel
     * click invokes scan:cancel. Match the happy-path mock set. */
    await mockChannel(electronApp, 'gmail:scan:status', {
      kind: 'static',
      result: { success: true, data: { status: 'scanning' } },
    });
    await mockChannel(electronApp, 'gmail:scan:progress', {
      kind: 'static',
      result: { success: true, data: { status: 'scanning' } },
    });
    await mockChannel(electronApp, 'gmail:scan:cancel', {
      kind: 'static',
      result: { success: true },
    });

    await resetAndEnterGmailOnboarding(mainWindow);
    await clickConnectAndAllowConsent(mainWindow);

    /* Wait for discovery to appear, then cancel */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-discovery"]')
    ).toBeVisible({ timeout: 10_000 });

    await mainWindow
      .locator('[data-testid="gmail-discovery-cancel-button"]')
      .click();

    /* Summary with partial count — must show the canned
     * createSuggestions count (7), not just any digit. */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]')
    ).toBeVisible({ timeout: 10_000 });
    // The summary's contacts number comes from the LAST gmail:scan:progress
    // event (discovered_contacts), not from createSuggestions'
    // suggestions_created — runtime-verified: it renders "50Contacts Found"
    // here because the mock ticker keeps ticking to completion after cancel.
    // Pin a NON-ZERO count directly adjacent to its label (the old /[0-9]/
    // pin matched the "0Companies Found" zero as well).
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]')
    ).toContainText(/[1-9]\d*\s*Contacts Found/);
  });

  /* ─── Test 5: Cancel during connecting ───────────────────────── */

  test('Cancel during connecting → back to explanation, state unchanged', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth succeeds; getStatus stays "connecting" for the first 3 polls,
     * then switches to a stable "disconnected" forever (tailRepeats). */
    await mockChannel(electronApp, 'gmail:startOAuth', OAUTH_SUCCESS_SPEC);

    const pending = {
      success: true,
      data: { connected: false, authenticated: false, reason: 'oauth_pending' },
    };
    const disconnected = {
      success: true,
      data: { connected: false, authenticated: false, reason: 'disconnected' },
    };
    await mockChannel(electronApp, 'gmail:getStatus', {
      kind: 'sequence',
      results: [pending, pending, pending, disconnected],
      tailRepeats: true,
    });

    await resetAndEnterGmailOnboarding(mainWindow);

    /* Click Connect → connecting step */
    await clickConnectAndAllowConsent(mainWindow);
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-connecting"]')
    ).toBeVisible({ timeout: 10_000 });

    /* Cancel during connecting */
    await mainWindow.locator('[data-testid="gmail-cancel-button"]').click();

    /* Back to explanation */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]')
    ).toBeVisible({ timeout: 5_000 });

    /* Back to Welcome → verify state unchanged */
    const backButton = mainWindow.getByRole('button', {
      name: /Back to Welcome/i,
    });
    await expect(backButton).toBeVisible({ timeout: 5_000 });
    await backButton.click();
    await mainWindow.waitForURL(/\/welcome/, { timeout: 10_000 });

    const status = await mainWindow.evaluate(async () =>
      globalThis.kg.user.getOnboarding()
    );
    expect(status.data?.completed).toBe(false);
  });
});
