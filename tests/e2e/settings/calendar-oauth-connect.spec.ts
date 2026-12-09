/**
 * Calendar connect flow E2E (gap-review 2026-08-07, MED item #14).
 *
 * Closes the coverage gap between the existing calendar spec's two states
 * (disconnected card render, connected-card refresh): the CONNECT transition
 * itself — disconnected card → Connect click → card flips to connected
 * WITHOUT a page reload — plus the failure path (no Google grant yet).
 *
 * REALITY CHECK vs the gap item's wording (verified by reading src/):
 * calendar v1 has NO OAuth flow of its own and NO renderer push event.
 * `calendar:connect` (src/plugins/calendar/handlers/calendarHandlers.ts:119)
 * reuses the existing Google grant and answers the invoke synchronously;
 * the RFC 8252 loopback + `gmail:oauth:completed` renderer event belongs to
 * the GMAIL connect flow only (VALID_EVENT_CHANNELS in
 * src/main/preload/helpers/channels.ts lists no calendar event). The
 * no-reload flip is therefore driven by connectIntegration →
 * reloadStatusFor('calendar') → a second `calendar:getStatus` invoke
 * (src/renderer/src/hooks/app/useIntegrationStatus.ts:222-238,320-343) —
 * and THAT plumbing is what these tests pin.
 *
 * Main-process calendar:* handlers are replaced via electronApp.evaluate
 * with the __calls payload-capture pattern from
 * settings-integrations-calendar.spec.ts. Fresh app per test: replaced
 * handlers are global main-process state.
 */
import type { Page } from 'playwright';
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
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

interface CalendarConnectMockState {
  connectCalls: unknown[];
  statusCalls: number;
  connected: boolean;
}

// Registered only while calendar is visible (AD-31, Story 89.2): conditional registration
// rather than test.skip(), so a hidden source leaves no perpetually-ignored
// test (Sonar S1607); the suite comes back as is when the source is un-hidden.
if (!isHiddenSource('calendar')) {
  test.describe('Settings — Calendar connect flow @regression @settings @integrations @calendar', () => {
    // Kept for a future un-hide; the source is hidden for every user.
    test.afterEach(async ({ consoleMonitor, logCapture }) => {
      consoleMonitor.assertNoErrors([
        /DevTools/,
        /Download the React DevTools/,
        /React does not recognize/,
        // Test 2 exercises the failure path: connectIntegration
        // logger.error's the failed connect before toasting it
        // (useIntegrationStatus.ts:345), and RendererLogger mirrors it to
        // console.error.
        /Failed to connect calendar/,
      ]);
      logCapture.assertNoFatalErrors();
    });

    test('Connect click flips the calendar card to connected without a reload, via a status re-fetch', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);

      // ─── 1. Stateful main-process mock: disconnected until connect ───────
      await electronApp.evaluate(async ({ ipcMain }) => {
        const g = globalThis as unknown as {
          __calendarConnectE2E?: CalendarConnectMockState;
        };
        g.__calendarConnectE2E = {
          connectCalls: [],
          statusCalls: 0,
          connected: false,
        };
        const state = g.__calendarConnectE2E;

        const removeIfRegistered = (channel: string) => {
          try {
            ipcMain.removeHandler(channel);
          } catch {
            // already absent
          }
        };

        removeIfRegistered('calendar:getStatus');
        ipcMain.handle('calendar:getStatus', async () => {
          state.statusCalls += 1;
          return state.connected
            ? {
                success: true,
                data: {
                  connected: true,
                  calendarSyncEnabled: true,
                  integration_id: 'e2e-google-account',
                  lastSyncAt: '2026-08-01T09:30:00Z',
                },
              }
            : {
                success: true,
                data: {
                  connected: false,
                  calendarSyncEnabled: false,
                  reason: 'No connected calendar account',
                },
              };
        });

        removeIfRegistered('calendar:connect');
        ipcMain.handle('calendar:connect', async (_event, payload) => {
          state.connectCalls.push(payload);
          state.connected = true;
          return {
            success: true,
            data: { connected: true, integration_id: 'e2e-google-account' },
          };
        });
      });

      // ─── 2. Settings → Integrations: disconnected calendar card ──────────
      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      const disconnectedCard = settings.getIntegrationCard('calendar');
      await expect(disconnectedCard).toBeVisible();
      // Exact disconnected status line (IntegrationCard buildStatusLine →
      // companies.notConnectedTo with the service display name).
      await expect(disconnectedCard).toContainText(
        'Not connected to Google Calendar'
      );
      const connectButton = settings.getConnectButton('calendar');
      await expect(connectButton).toBeEnabled();

      const statusCallsBeforeConnect = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __calendarConnectE2E?: CalendarConnectMockState;
        };
        return g.__calendarConnectE2E?.statusCalls ?? 0;
      });

      // Arm a reload canary: a page reload would wipe this marker, so its
      // survival proves the connected state arrived via IPC + React state,
      // not via any full-page refresh.
      await mainWindow.evaluate(() => {
        (window as unknown as { __pfReloadCanary?: string }).__pfReloadCanary =
          'armed';
      });

      // ─── 3. Connect ──────────────────────────────────────────────────────
      await connectButton.click();

      // Success toast fires only after the status re-fetch resolved
      // (connectIntegration: reloadStatusFor precedes toast.success).
      await expect(
        mainWindow.getByText('calendar connected', { exact: true })
      ).toBeVisible({ timeout: 10_000 });

      // ─── 4. Card flips to connected — same page, no reload ───────────────
      const connectedTrigger = settings.getViewDetailsTrigger('calendar');
      await expect(connectedTrigger).toBeVisible({ timeout: 10_000 });
      await expect(
        mainWindow.locator('[data-testid="calendar-status-badge"]')
      ).toHaveText('Connected');
      // The disconnected card variant is gone (state settled: flip completed).
      await expect(disconnectedCard).not.toBeVisible();

      const canary = await mainWindow.evaluate(
        () =>
          (window as unknown as { __pfReloadCanary?: string }).__pfReloadCanary
      );
      expect(canary).toBe('armed');

      // ─── 5. Main-side read-back: invocation shape + status re-fetch ──────
      const mockState = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __calendarConnectE2E?: CalendarConnectMockState;
        };
        return {
          connectCalls: g.__calendarConnectE2E?.connectCalls ?? [],
          statusCalls: g.__calendarConnectE2E?.statusCalls ?? 0,
        };
      });
      // Exactly one connect invocation, and its payload must be an EMPTY
      // OBJECT — `schemas.calendar.connect` is z.object({}).strict(), so an
      // undefined payload (the calendar:refresh regression class) or any
      // extra key would fail validation against the real handler.
      expect(mockState.connectCalls).toEqual([{}]);
      // The flip was driven by at least one additional calendar:getStatus
      // round-trip after the connect (reloadStatusFor plumbing).
      expect(mockState.statusCalls).toBeGreaterThan(statusCallsBeforeConnect);
    });

    test('failed connect (no Google grant) surfaces the backend error and leaves the card disconnected', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);

      await electronApp.evaluate(async ({ ipcMain }) => {
        const g = globalThis as unknown as {
          __calendarConnectE2E?: CalendarConnectMockState;
        };
        g.__calendarConnectE2E = {
          connectCalls: [],
          statusCalls: 0,
          connected: false,
        };
        const state = g.__calendarConnectE2E;

        const removeIfRegistered = (channel: string) => {
          try {
            ipcMain.removeHandler(channel);
          } catch {
            // already absent
          }
        };

        removeIfRegistered('calendar:getStatus');
        ipcMain.handle('calendar:getStatus', async () => {
          state.statusCalls += 1;
          return {
            success: true,
            data: {
              connected: false,
              calendarSyncEnabled: false,
              reason: 'No connected calendar account',
            },
          };
        });

        // The exact error the real handler returns when no primary Google
        // account exists (calendarHandlers.ts:132-135).
        removeIfRegistered('calendar:connect');
        ipcMain.handle('calendar:connect', async (_event, payload) => {
          state.connectCalls.push(payload);
          return {
            success: false,
            error: 'Connect Gmail first — calendar reuses the Google grant.',
          };
        });
      });

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');

      const disconnectedCard = settings.getIntegrationCard('calendar');
      await expect(disconnectedCard).toBeVisible();
      const connectButton = settings.getConnectButton('calendar');
      await expect(connectButton).toBeEnabled();

      await connectButton.click();

      // The backend's error message must reach the user verbatim (toast
      // description = result.error via connectIntegration's thrown Error).
      await expect(
        mainWindow.getByText(
          'Connect Gmail first — calendar reuses the Google grant.',
          { exact: true }
        )
      ).toBeVisible({ timeout: 10_000 });

      // Error flow settled (toast shown): the card never flipped and the
      // button is usable again for a retry.
      await expect(disconnectedCard).toBeVisible();
      await expect(
        settings.getViewDetailsTrigger('calendar')
      ).not.toBeVisible();
      await expect(connectButton).toBeEnabled();

      const mockState = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __calendarConnectE2E?: CalendarConnectMockState;
        };
        return { connectCalls: g.__calendarConnectE2E?.connectCalls ?? [] };
      });
      expect(mockState.connectCalls).toEqual([{}]);
    });
  });
}
