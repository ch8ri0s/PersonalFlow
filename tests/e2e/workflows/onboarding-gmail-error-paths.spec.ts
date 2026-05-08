/**
 * Gmail Onboarding Error Paths E2E Tests
 *
 * Covers all actionable error states in GmailOnboarding.tsx and the
 * corresponding IPC handler failure returns.
 *
 * Mock pattern: unregister real handlers via `removeIfRegistered`, then
 * `ipcMain.handle` with deterministic stubs. Same pattern as
 * onboarding-gmail-happy-path.spec.ts.
 *
 * Error paths tested:
 *   1. OAuth start fails          → error overlay with retry / tryManual / skip
 *   2. Retry after OAuth failure   → second failure, same overlay persists
 *   3. Scan start fails            → error overlay on discovery step
 *   4. Cancel during scan          → summary with partial count
 *   5. Cancel during connecting    → back to explanation, state unchanged
 */
import { test, expect } from '../fixtures/electron-app.fixture';

/* ─── helpers ─────────────────────────────────────────────────────── */

/**
 * Remove any existing handler (real or stub) and register a new stub.
 * Single call keeps the test noise down.
 */
async function mockChannel(
  electronApp: import('@playwright/test').ElectronApplication,
  channel: string,
  handler: () => Promise<unknown> | unknown,
) {
  await electronApp.evaluate(async ({ ipcMain }, payload: { channel: string; handler: () => Promise<unknown> | unknown }) => {
    try { ipcMain.removeHandler(payload.channel); } catch { /* already absent */ }
    ipcMain.handle(payload.channel, payload.handler);
  }, { channel, handler });
}

/* ─── Test 1: OAuth start fails → error overlay ─────────────────── */

test.describe('Gmail onboarding error paths', () => {
  test('OAuth start error → error overlay with retry / tryManual / skip buttons', async ({
    electronApp,
    mainWindow,
  }) => {
    /* Mock: OAuth fails */
    await mockChannel(electronApp, 'gmail:startOAuth', async () => ({
      success: false,
      error: 'Gmail service not available',
    }));

    /* Reset → land on Welcome */
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    /* Navigate into Gmail onboarding */
    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 10_000 });

    /* Click Connect → error */
    await mainWindow.locator('[data-testid="gmail-connect-button"]').click();

    /* Assert error overlay */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]'),
    ).toBeVisible({ timeout: 5_000 });

    /* Assert buttons */
    await expect(mainWindow.getByRole('button', { name: /Retry/i })).toBeVisible();
    await expect(mainWindow.getByRole('button', { name: /Try Manual/i })).toBeVisible();
    await expect(mainWindow.getByRole('button', { name: /Skip/i })).toBeVisible();
  });

  /* ─── Test 2: Retry after OAuth failure ──────────────────────── */

  test('Retry after OAuth failure → second failure, overlay persists', async ({
    electronApp,
    mainWindow,
  }) => {
    let attempt = 0;
    await mockChannel(electronApp, 'gmail:startOAuth', async () => {
      attempt++;
      return { success: false, error: 'Gmail service not available' };
    });

    /* Reset → Welcome */
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    /* Enter Gmail onboarding */
    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 10_000 });

    /* First click → error */
    await mainWindow.locator('[data-testid="gmail-connect-button"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]'),
    ).toBeVisible({ timeout: 5_000 });

    /* Retry → second error */
    await mainWindow.getByRole('button', { name: /Retry/i }).click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]'),
    ).toBeVisible({ timeout: 5_000 });
  });

  /* ─── Test 3: Scan start fails ───────────────────────────────── */

  test('Scan start error → error overlay on discovery step', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth success + connected immediately */
    await mockChannel(electronApp, 'gmail:startOAuth', async () => ({
      success: true,
      data: { auth_url: 'https://mock.invalid/oauth', state: 's', integration_id: 'i' },
    }));
    await mockChannel(electronApp, 'gmail:getStatus', async () => ({
      success: true,
      data: { connected: true, authenticated: true, integration_id: 'i', email: 't@e.com' },
    }));

    /* Reset → Welcome → Gmail onboarding */
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 10_000 });
    await mainWindow.locator('[data-testid="gmail-connect-button"]').click();

    /* Scan start fails */
    await mockChannel(electronApp, 'gmail:scan:start', async () => ({
      success: false,
      error: 'Scan service unavailable',
    }));

    /* Poll handlers the mock still needs */
    await mockChannel(electronApp, 'gmail:scan:status', async () => ({
      success: true, data: { status: 'idle' },
    }));
    await mockChannel(electronApp, 'gmail:scan:progress', async () => ({
      success: true, data: { status: 'idle' },
    }));

    /* Wait for connecting → discovery transition, then assert error */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-error"]'),
    ).toBeVisible({ timeout: 8_000 });
  });

  /* ─── Test 4: Cancel during scan ─────────────────────────────── */

  test('Cancel during scan → summary with partial count', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth success + connected */
    await mockChannel(electronApp, 'gmail:startOAuth', async () => ({
      success: true,
      data: { auth_url: 'https://mock.invalid/oauth', state: 's', integration_id: 'i' },
    }));
    await mockChannel(electronApp, 'gmail:getStatus', async () => ({
      success: true,
      data: { connected: true, authenticated: true, integration_id: 'i', email: 't@e.com' },
    }));

    /* Scan: 3 ticks then cancelled */
    await mockChannel(electronApp, 'gmail:scan:start', async () => {
      const win = (await import('electron')).BrowserWindow.getAllWindows()[0];
      if (!win) return { success: true };

      let scanned = 0;
      const tick = () => {
        if (win.isDestroyed()) return;
        scanned += 5;
        win.webContents.send('gmail:scan:progress', {
          status: scanned >= 15 ? 'cancelled' : 'scanning',
          total_emails: 100,
          scanned_emails: Math.min(scanned, 15),
          discovered_contacts: Math.floor(scanned / 2),
          discovered_companies: 0,
          duplicates_skipped: 0,
          noise_filtered: 0,
          started_at: new Date().toISOString(),
          scan_rate_per_minute: 600,
          estimated_remaining_seconds: 0,
        });
        if (scanned < 15) setTimeout(tick, 200);
      };
      setTimeout(tick, 150);
      return { success: true };
    });

    await mockChannel(electronApp, 'gmail:scan:createSuggestions', async () => ({
      success: true,
      data: { total_discovered: 7, suggestions_created: 7 },
    }));

    /* Reset → Welcome → Gmail onboarding */
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 10_000 });
    await mainWindow.locator('[data-testid="gmail-connect-button"]').click();

    /* Wait for discovery to appear, then cancel */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-discovery"]'),
    ).toBeVisible({ timeout: 10_000 });

    await mainWindow.locator('[data-testid="gmail-discovery-cancel-button"]').click();

    /* Summary with partial count */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]'),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]'),
    ).toContainText(/[0-9]/);
  });

  /* ─── Test 5: Cancel during connecting ───────────────────────── */

  test('Cancel during connecting → back to explanation, state unchanged', async ({
    electronApp,
    mainWindow,
  }) => {
    /* OAuth succeeds but getStatus stays disconnected */
    let connectCount = 0;
    await mockChannel(electronApp, 'gmail:startOAuth', async () => ({
      success: true,
      data: { auth_url: 'https://mock.invalid/oauth', state: 's', integration_id: 'i' },
    }));
    await mockChannel(electronApp, 'gmail:getStatus', async () => {
      connectCount++;
      if (connectCount <= 3) {
        // First few polls: still connecting
        return {
          success: true,
          data: { connected: false, authenticated: false, reason: 'oauth_pending' },
        };
      }
      // After cancel, stop polling — just return idle
      return { success: true, data: { connected: false, authenticated: false, reason: 'disconnected' } };
    });

    /* Reset → Welcome → Gmail onboarding */
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });

    /* Enter Gmail onboarding */
    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 10_000 });

    /* Click Connect → connecting step */
    await mainWindow.locator('[data-testid="gmail-connect-button"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-connecting"]'),
    ).toBeVisible({ timeout: 10_000 });

    /* Cancel during connecting */
    await mainWindow.locator('[data-testid="gmail-cancel-button"]').click();

    /* Back to explanation */
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]'),
    ).toBeVisible({ timeout: 5_000 });

    /* Back to Welcome → verify state unchanged */
    const backButton = mainWindow.getByRole('button', { name: /Back to Welcome/i });
    await expect(backButton).toBeVisible({ timeout: 5_000 });
    await backButton.click();
    await mainWindow.waitForURL(/\/welcome/, { timeout: 10_000 });

    const status = await mainWindow.evaluate(async () =>
      globalThis.kg.user.getOnboarding(),
    );
    expect(status.data?.completed).toBe(false);
  });
});
