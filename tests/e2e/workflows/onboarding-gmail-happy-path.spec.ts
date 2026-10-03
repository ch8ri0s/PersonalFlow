/**
 * Onboarding Welcome → Gmail happy-path E2E (Story 5.12 + 5.13 + 5.14)
 *
 * Drives the full Welcome → Gmail-onboarding flow with a mocked main-process
 * Gmail surface so the test runs deterministically in CI without real OAuth
 * or Gmail API credentials.
 *
 * What's mocked (via `electronApp.evaluate(...)` — the only file in this repo
 * that reaches into main-process internals from a test):
 *   - `gmail:startOAuth`         → returns success, doesn't open a browser
 *   - `gmail:getStatus`          → returns `{ connected: true, authenticated: true }`
 *   - `gmail:scan:start`         → returns success and schedules 100 emails of
 *                                   fake progress events leading to ~50 unique
 *                                   senders + a final `'completed'` event
 *   - `gmail:scan:cancel`        → returns success
 *   - `gmail:scan:createSuggestions` → returns `{ suggestions_created: 50 }`
 *
 * What's exercised end-to-end (real code, not mocked):
 *   - Welcome screen rendering + Gmail-path entry
 *   - The `connecting` polling loop (`gmail:getStatus` poll every 2s)
 *   - The `discovery` step counter wiring (preload's snake→camel transformer
 *     for `discovered_contacts`)
 *   - The auto-transition from progress `status: 'completed'` to summary
 *   - Summary screen rendering with the final count
 *
 * Validates AC1 + AC4 (Story 5.12 — lite scan invocation), the renderer-side
 * counter wiring fixed in PR #262, and the end-to-end Welcome-path UX.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';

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

test.describe('Onboarding Gmail happy path with 100-email mock @regression @workflows @onboarding @gmail', () => {
  test('Welcome → Gmail → discovery (100 emails / 50 senders) → summary', async ({
    electronApp,
    mainWindow,
  }) => {
    // ─── 1. Mock the main-process Gmail IPC surface ────────────────────
    //
    // We unregister the real handlers and replace them with deterministic
    // stubs. The fake `gmail:scan:start` schedules a series of progress
    // events that mirror what GmailScanService emits in production: a
    // batch-by-batch climb in scanned_emails + discovered_contacts, ending
    // with a final `status: 'completed'` event.
    await electronApp.evaluate(async ({ ipcMain, BrowserWindow }) => {
      const removeIfRegistered = (channel: string) => {
        try {
          ipcMain.removeHandler(channel);
        } catch {
          // already absent
        }
      };

      // gmail:startOAuth — success, no browser launch.
      removeIfRegistered('gmail:startOAuth');
      ipcMain.handle('gmail:startOAuth', async () => ({
        success: true,
        data: {
          auth_url: 'https://mock.invalid/oauth',
          state: 'mock-state',
          integration_id: 'mock-integration-id',
        },
      }));

      // gmail:getStatus — already connected. Renderer polls this every 2s.
      removeIfRegistered('gmail:getStatus');
      ipcMain.handle('gmail:getStatus', async () => ({
        success: true,
        data: {
          connected: true,
          authenticated: true,
          integration_id: 'mock-integration-id',
          email: 'test@example.com',
        },
      }));

      // gmail:scan:cancel — no-op success.
      removeIfRegistered('gmail:scan:cancel');
      ipcMain.handle('gmail:scan:cancel', async () => ({ success: true }));

      // gmail:scan:status / gmail:scan:progress query — idle.
      removeIfRegistered('gmail:scan:status');
      ipcMain.handle('gmail:scan:status', async () => ({
        success: true,
        data: { status: 'idle' },
      }));
      removeIfRegistered('gmail:scan:progress');
      ipcMain.handle('gmail:scan:progress', async () => ({
        success: true,
        data: { status: 'idle' },
      }));

      // gmail:scan:createSuggestions — canned count matching final progress.
      removeIfRegistered('gmail:scan:createSuggestions');
      ipcMain.handle('gmail:scan:createSuggestions', async () => ({
        success: true,
        data: { total_discovered: 50, suggestions_created: 50 },
      }));

      // gmail:scan:start — schedule fake progress events that simulate a
      // 100-email scan producing 50 unique senders.
      removeIfRegistered('gmail:scan:start');
      ipcMain.handle('gmail:scan:start', async () => {
        const win = BrowserWindow.getAllWindows()[0];
        if (!win) return { success: true };

        const TOTAL = 100;
        const BATCHES = 10;
        const PER_BATCH = TOTAL / BATCHES; // 10 messages per tick
        let scanned = 0;
        let discovered = 0;

        const emit = (status: 'scanning' | 'completed') => {
          if (win.isDestroyed()) return;
          win.webContents.send('gmail:scan:progress', {
            status,
            total_emails: TOTAL,
            scanned_emails: scanned,
            discovered_contacts: discovered,
            discovered_companies: Math.floor(discovered * 0.4),
            duplicates_skipped: 0,
            noise_filtered: scanned - discovered,
            started_at: new Date().toISOString(),
            scan_rate_per_minute: 600,
            estimated_remaining_seconds: Math.max(
              0,
              Math.floor((TOTAL - scanned) / 10)
            ),
          });
        };

        const tick = () => {
          scanned = Math.min(TOTAL, scanned + PER_BATCH);
          // ~50% of "scanned" emails yield a unique discovered sender.
          discovered = Math.floor(scanned / 2);
          if (scanned >= TOTAL) {
            emit('completed');
          } else {
            emit('scanning');
            setTimeout(tick, 250);
          }
        };

        // 250ms per batch × 10 batches = ~2.5s total scan, slow enough that
        // the discovery step is unambiguously visible to Playwright before
        // the final `'completed'` event auto-transitions to summary. Initial
        // 200ms delay so the renderer's onProgress listener has time to
        // subscribe before the first event fires.
        setTimeout(tick, 200);
        return { success: true };
      });
    });

    // ─── 2. Reset onboarding state and reload to land on Welcome ────────
    await mainWindow.evaluate(async () => {
      await globalThis.kg.user.updateOnboarding(0, false);
      globalThis.localStorage.removeItem('personalflow:onboarding_status');
    });
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });

    // Welcome screen renders.
    await expect(mainWindow).toHaveURL(/\/welcome/, { timeout: 5_000 });
    await expect(
      mainWindow.locator('[data-testid="welcome-path-gmail"]')
    ).toBeVisible({ timeout: 10_000 });

    // ─── 3. Click the Welcome Gmail card → navigates to /onboarding/gmail
    //
    // The Welcome page's Gmail path button is just a router link. After it
    // navigates, the GmailOnboarding wizard renders its `explanation` step
    // which has a SECOND "Connect Gmail" button (testid `gmail-connect-button`)
    // that actually triggers the OAuth IPC. Both clicks are required.
    await mainWindow.locator('[data-testid="welcome-path-gmail"]').click();
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-explanation"]')
    ).toBeVisible({ timeout: 10_000 });
    await clickConnectAndAllowConsent(mainWindow);

    // The wizard transitions to connecting → discovery. The renderer polls
    // gmail:getStatus every 2s; with our mock returning `connected: true`
    // the first poll succeeds and discovery starts.
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-discovery"]')
    ).toBeVisible({ timeout: 15_000 });

    // ─── 4. Discovery counter climbs from 0 toward 50 ───────────────────
    // The contacts counter is rendered next to the contacts label. We
    // assert it eventually shows a non-zero, non-trivial value — the
    // exact ramp depends on event timing but the final value should be 50.
    const discoveryStep = mainWindow.locator(
      '[data-testid="gmail-onboarding-discovery"]'
    );
    await expect(discoveryStep).toContainText(/[1-9]\d/, { timeout: 5_000 });

    // ─── 5. Auto-transition to summary on `'completed'` ─────────────────
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]')
    ).toBeVisible({ timeout: 10_000 });

    // Final count = createSuggestions's canned 50.
    await expect(
      mainWindow.locator('[data-testid="gmail-onboarding-summary"]')
    ).toContainText('50');
  });
});
