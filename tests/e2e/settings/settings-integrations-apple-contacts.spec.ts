/**
 * Apple Contacts (macContacts) integration settings — e2e.
 *
 * The macContacts card renders only when the platform reports darwin AND
 * macContacts:getStatus reports connected — so the macContacts:* handlers the
 * panel touches are replaced with deterministic mocks (no real Contacts
 * permission involved). Mock installation happens in the test body AFTER the
 * renderer reports services ready: installing in beforeEach races plugin
 * handler registration during app boot, and the late real registration
 * replaces the mock.
 *
 * @tags @regression @settings @integrations @apple-contacts
 */
import type { ElectronApplication, Page } from 'playwright';
import { test, expect } from '../fixtures/electron-app.fixture';
import { SettingsPage } from '../pages';

async function installAppleMocks(
  electronApp: ElectronApplication,
  mainWindow: Page
): Promise<void> {
  // Handlers register asynchronously during boot — wait until the main
  // process reports ready before replacing them, or the real registration
  // will land after (and on top of) the mocks.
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

  await electronApp.evaluate(async ({ ipcMain }) => {
    const handle = (channel: string, data: unknown) => {
      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, async () => ({ success: true, data }));
    };
    handle('macContacts:getStatus', {
      available: true,
      connected: true,
      permission: 'authorized',
      contactCount: 3,
      sampleNames: ['Ada Lovelace', 'Alan Turing', 'Grace Hopper'],
    });
    handle('macContacts:getPermissionStatus', { status: 'authorized' });
    // sync-all-button renders only post-import (syncStates.length > 0).
    handle('macContacts:getSyncStates', [
      {
        id: 'state-1',
        contact_id: 'contact-1',
        contact_name: 'Ada Lovelace',
        apple_identifier: 'apple-id-1',
        last_synced: '2026-07-18T08:00:00Z',
        sync_status: 'synced',
        sync_direction: 'from_apple',
        metadata: {},
      },
    ]);
    handle('macContacts:getSyncHealth', {
      last_sync_completed_at: '2026-07-18T08:00:00Z',
      token_state: 'valid',
      pending_conflicts: 0,
    });
    handle('macContacts:getWriteBackStatus', {
      pending: 0,
      failed: 0,
      completed: 0,
    });
    handle('connector:get-recent-syncs', []);
  });
}

// The macContacts card exists only on macOS — on any other platform the
// panel never renders and there is nothing to assert. Register the suite
// conditionally instead of test.skip() so non-darwin runs collect zero
// tests here rather than reporting perpetually-ignored ones (Sonar S1607).
// CI runs the e2e project exclusively on macos-latest, so in CI this suite
// always runs.
if (process.platform === 'darwin') {
  test.describe('Settings — Apple Contacts integration @regression @settings @integrations', () => {
    test('connected card opens detail dialog with the Apple sync panel', async ({
      electronApp,
      mainWindow,
    }) => {
      await installAppleMocks(electronApp, mainWindow);

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      const dialog = await settings.openIntegrationDetail('macContacts');

      // The sync UI lives inside the detail dialog, not on the card.
      await expect(
        dialog.locator('[data-testid="sync-all-button"]')
      ).toBeVisible();
      await expect(
        dialog.locator('[data-testid="auto-sync-toggle"]')
      ).toBeVisible();
    });

    test('auto-sync toggle reflects and persists the setting', async ({
      electronApp,
      mainWindow,
    }) => {
      await installAppleMocks(electronApp, mainWindow);

      // Capture the setter IPC payload in the main process: the UI flip
      // alone only proves renderer state changed; the captured
      // macContacts:setAutoSync call proves the new value was sent to the
      // main process for persistence (same __calls pattern as
      // settings-integrations-calendar.spec.ts).
      await electronApp.evaluate(async ({ ipcMain }) => {
        const g = globalThis as unknown as {
          __setAutoSyncCalls?: unknown[];
        };
        g.__setAutoSyncCalls = [];
        ipcMain.removeHandler('macContacts:setAutoSync');
        ipcMain.handle('macContacts:setAutoSync', async (_event, payload) => {
          g.__setAutoSyncCalls!.push(payload);
          return { success: true, data: undefined };
        });
      });

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      const dialog = await settings.openIntegrationDetail('macContacts');
      const toggle = dialog.locator('[data-testid="auto-sync-toggle"]');
      await expect(toggle).toBeVisible();

      const before = await toggle.getAttribute('aria-checked');
      await toggle.click();
      await expect
        .poll(async () => toggle.getAttribute('aria-checked'))
        .not.toBe(before);

      // The setter must have fired with the flipped value.
      await expect
        .poll(async () =>
          electronApp.evaluate(() => {
            const g = globalThis as unknown as {
              __setAutoSyncCalls?: unknown[];
            };
            return g.__setAutoSyncCalls?.length ?? 0;
          })
        )
        .toBeGreaterThan(0);
      const firstPayload = await electronApp.evaluate(() => {
        const g = globalThis as unknown as { __setAutoSyncCalls?: unknown[] };
        return g.__setAutoSyncCalls?.[0];
      });
      expect(firstPayload).toMatchObject({ enabled: before !== 'true' });
    });
  });
}
