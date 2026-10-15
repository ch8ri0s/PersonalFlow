/**
 * Auto-Update E2E Tests
 *
 * Battle-tests the real electron-updater pipeline against the live
 * ch8ri0s/personalflow-releases GitHub release feed.
 *
 * Tags: @regression @update @slow
 *
 * Run: npx playwright test tests/e2e/updates/auto-update.spec.ts --headed
 *
 * Requires: network access to https://www.personalflow.ai/update
 * Excluded from: test:e2e:regression (--grep-invert @slow), test:e2e:fast
 */
import { test, expect, type Page } from '@playwright/test';
import { electronFixture } from '../fixtures/electron-app.fixture';

// 2.5-minute budget per test — real network + real download initiation
// (45 s banner wait + 30 s progress wait + 5 s delay + margin = ~150 s minimum)
test.setTimeout(150_000);

/**
 * `bypassOnboarding` reloads the renderer after the silent startup check may
 * already have emitted `update-available`, so that event is lost. Re-check
 * once the shell (and UpdateNotification) is mounted.
 */
async function retriggerUpdateCheck(mainWindow: Page): Promise<void> {
  await mainWindow.evaluate(async () => {
    const kg = (
      window as unknown as {
        kg?: { version?: { check?: () => Promise<unknown> } };
      }
    ).kg;
    if (!kg?.version?.check) {
      throw new Error('window.kg.version.check missing');
    }
    await kg.version.check();
  });
}

test.describe('Auto-Update Pipeline @regression @update @slow', () => {
  test('detects remote update when running version N-1 and shows notification banner', async () => {
    // Launch with a version older than the live release (0.5.3 at time of writing)
    // FORCE_APP_VERSION causes app.getVersion() to return '0.5.2' in the main process.
    const fixture = await electronFixture.launch({
      env: { FORCE_APP_VERSION: '0.5.2' },
      disableAI: true,
    });

    const { mainWindow, cleanup } = fixture;

    try {
      await retriggerUpdateCheck(mainWindow);

      // electron-updater hits https://www.personalflow.ai/update/latest-mac.yml,
      // compares 0.5.2 < latest, emits update-available → IPC push → banner shown.
      const banner = mainWindow.locator('[data-testid="update-notification"]');
      await expect(banner).toBeVisible({ timeout: 45_000 });

      // Banner must report a version newer than what we injected
      const versionText = mainWindow.locator(
        '[data-testid="update-notification-version-text"]'
      );
      await expect(versionText).toBeVisible();
      const text = await versionText.textContent();
      expect(text).toBeTruthy();
      // Version text contains the remote version (e.g. "0.5.3 is available")
      // We don't hardcode 0.5.3 — just assert it doesn't contain our fake version
      expect(text).not.toContain('0.5.2');
      expect(text).toMatch(/\d+\.\d+\.\d+/);

      // "Download Now" button must be present and enabled
      const downloadBtn = mainWindow.locator(
        '[data-testid="update-notification-download-button"]'
      );
      await expect(downloadBtn).toBeVisible();
      await expect(downloadBtn).toBeEnabled();
    } finally {
      await cleanup();
    }
  });

  test('triggers download and shows progress bar after clicking Download Now', async () => {
    // Fresh launch — each test is fully isolated
    const fixture = await electronFixture.launch({
      env: { FORCE_APP_VERSION: '0.5.2' },
      disableAI: true,
    });

    const { mainWindow, cleanup } = fixture;

    try {
      await retriggerUpdateCheck(mainWindow);

      // Wait for banner (same as test 1)
      const banner = mainWindow.locator('[data-testid="update-notification"]');
      await expect(banner).toBeVisible({ timeout: 45_000 });

      // Click Download Now
      const downloadBtn = mainWindow.locator(
        '[data-testid="update-notification-download-button"]'
      );
      await expect(downloadBtn).toBeVisible();
      await downloadBtn.click();

      // Progress section appears once electron-updater starts sending download-progress events.
      // Allow 30 s for the IPC event to arrive and React to re-render.
      const progressSection = mainWindow.locator(
        '[data-testid="update-notification-progress-section"]'
      );
      await expect(progressSection).toBeVisible({ timeout: 30_000 });

      // The actual progress bar must be present with the correct ARIA role
      const progressBar = mainWindow.locator(
        '[data-testid="update-notification-progress-bar"]'
      );
      await expect(progressBar).toBeVisible();
      await expect(progressBar).toHaveAttribute('role', 'progressbar');

      // aria-valuenow must be a non-negative number
      const valuenow = await progressBar.getAttribute('aria-valuenow');
      expect(Number(valuenow)).toBeGreaterThanOrEqual(0);
    } finally {
      await cleanup();
    }
  });
});
