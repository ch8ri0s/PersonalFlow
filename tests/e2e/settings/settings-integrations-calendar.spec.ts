/**
 * Calendar integration settings — e2e.
 *
 * Deterministic without real OAuth: the calendar:* main-process handlers are
 * replaced via electronApp.evaluate (same pattern as the Gmail onboarding
 * specs). Covers the disconnected card, the connected card → detail dialog,
 * and the Refresh action (regression: calendar:refresh used to be invoked
 * without a payload and always failed strict Zod validation).
 *
 * @tags @regression @settings @integrations @calendar
 */
import type { Page } from 'playwright';
import { test, expect } from '../fixtures/electron-app.fixture';
import { SettingsPage } from '../pages';
import { isHiddenSource } from '../../../src/shared/hiddenSources';

/** Handlers register asynchronously during boot — replace them only after
 *  the main process reports ready, or the late real registration wins. */
async function waitForServicesReady(mainWindow: Page): Promise<void> {
  await expect
    .poll(async () =>
      mainWindow.evaluate(async () => {
        const res = await (
          window as unknown as { kg: any }
        ).kg.isServicesReady();
        return res?.data?.ready === true;
      })
    )
    .toBe(true);
}

// Registered only while calendar is visible (AD-31, Story 89.2): conditional registration
// rather than test.skip(), so a hidden source leaves no perpetually-ignored
// test (Sonar S1607); the suite comes back as is when the source is un-hidden.
if (!isHiddenSource('calendar')) {
  test.describe('Settings — Calendar integration @regression @settings @integrations', () => {
    // Kept for a future un-hide; the source is hidden for every user.
    test('shows the disconnected calendar card with an enabled connect button', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);
      await electronApp.evaluate(async ({ ipcMain }) => {
        ipcMain.removeHandler('calendar:getStatus');
        ipcMain.handle('calendar:getStatus', async () => ({
          success: true,
          data: { connected: false },
        }));
      });

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      await expect(settings.getIntegrationCard('calendar')).toBeVisible();
      await expect(settings.getConnectButton('calendar')).toBeEnabled();
    });

    test('connected calendar opens the detail dialog and Refresh succeeds', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);
      await electronApp.evaluate(async ({ ipcMain }) => {
        const g = globalThis as unknown as {
          __calendarRefreshCalls?: unknown[];
        };
        g.__calendarRefreshCalls = [];

        ipcMain.removeHandler('calendar:getStatus');
        ipcMain.handle('calendar:getStatus', async () => ({
          success: true,
          data: {
            connected: true,
            lastSyncAt: '2026-07-18T08:00:00Z',
            calendarSyncEnabled: true,
          },
        }));
        ipcMain.removeHandler('calendar:refresh');
        ipcMain.handle('calendar:refresh', async (_event, payload) => {
          g.__calendarRefreshCalls!.push(payload);
          return { success: true, data: { connected: true } };
        });
        ipcMain.removeHandler('connector:get-recent-syncs');
        ipcMain.handle('connector:get-recent-syncs', async () => ({
          success: true,
          data: [],
        }));
      });

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      const dialog = await settings.openIntegrationDetail('calendar');
      await expect(
        dialog.locator('[data-testid="integration-detail-status-badge"]')
      ).toBeVisible();

      await dialog
        .locator('[data-testid="integration-detail-refresh-button"]')
        .click();

      // The renderer must send an (empty-object) payload — undefined fails the
      // strict Zod schema and surfaced as a permanent "failed to refresh".
      await expect
        .poll(async () =>
          electronApp.evaluate(() => {
            const g = globalThis as unknown as {
              __calendarRefreshCalls?: unknown[];
            };
            return g.__calendarRefreshCalls?.length ?? 0;
          })
        )
        .toBeGreaterThan(0);
      const firstPayload = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __calendarRefreshCalls?: unknown[];
        };
        return g.__calendarRefreshCalls?.[0];
      });
      expect(firstPayload).not.toBeUndefined();
    });
  });
}
