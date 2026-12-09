/**
 * Settings → Integrations Panel E2E Tests
 * Covers IntegrationsPanel, IntegrationCard, and LinkedInExtensionCard render
 * assertions, and the fresh-DB Gmail consent disclosure lifecycle.
 * Tags: @regression @settings @integrations
 */
import type { Page } from 'playwright';
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';
import {
  areAllHidden,
  isHiddenSource,
} from '../../../src/shared/hiddenSources';

// Positive tests for a hidden source stay for a future un-hide: they are
// registered only while the source is visible (AD-31, Story 89.2), not
// test.skip()ped, so no perpetually-ignored test remains (Sonar S1607).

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

/** Main-process counter for the stubbed `gmail:startOAuth` handler. */
interface StartOAuthCounter {
  __gmailStartOAuthCalls?: number;
}

test.describe('Settings Integrations Panel @regression @settings @integrations', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
    await settingsPage.clickTab('integrations');
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  if (!isHiddenSource('gmail')) {
    test('Gmail card shows disconnected state with connect button', async ({
      mainWindow,
    }) => {
      // Gmail card uses dynamic testid: `${id}-integration-card` where id="gmail"
      const gmailCard = mainWindow.locator(
        '[data-testid="gmail-integration-card"]'
      );
      await expect(gmailCard).toBeVisible();

      // Connect button is visible when not connected
      const connectButton = mainWindow.locator(
        '[data-testid="gmail-connect-button"]'
      );
      await expect(connectButton).toBeVisible();
      await expect(connectButton).toBeEnabled();

      // Help link is always present
      const helpLink = mainWindow.locator('[data-testid="gmail-help-link"]');
      await expect(helpLink).toBeVisible();
    });
  }

  if (!isHiddenSource('linkedin')) {
    test('LinkedIn extension card shows disconnected sideloading affordances', async ({
      mainWindow,
    }) => {
      const linkedinCard = mainWindow.locator(
        '[data-testid="linkedin-integration-card"]'
      );
      await expect(linkedinCard).toBeVisible();

      // Sideloading affordances (LinkedInExtensionCard.tsx): the
      // open-extension-folder button and the help link render in every state.
      const openFolderButton = linkedinCard.locator(
        '[data-testid="linkedin-open-extension-folder"]'
      );
      await expect(openFolderButton).toBeVisible();
      await expect(openFolderButton).toBeEnabled();
      await expect(
        linkedinCard.locator('[data-testid="linkedin-help-link"]')
      ).toBeVisible();

      // Fresh fixture: no Chrome extension is talking to the local server.
      // The connected badge is driven by real extension traffic
      // (linkedin:healthCheck → data.extensionConnected, NOT the always-true
      // server self-ping), so it must be absent here.
      await expect(
        linkedinCard.locator(
          '[data-testid="linkedin-extension-connected-badge"]'
        )
      ).not.toBeVisible();
    });
  }

  // Story 89.2 (AD-31): no hidden source card, no LinkedIn DMA card; Apple
  // Contacts stays on macOS only.
  if (areAllHidden(['gmail', 'linkedin', 'calendar', 'outlook'])) {
    test('offers no card for a hidden source and no LinkedIn DMA card', async ({
      mainWindow,
    }) => {
      const platform = await mainWindow.evaluate(
        () =>
          (window as unknown as { electron?: { platform?: string } }).electron
            ?.platform
      );
      await expect(
        mainWindow.locator('[data-testid="mcp-settings-section"]')
      ).toBeVisible();

      // Every card's test ids start with its service id (connected or not);
      // `linkedin-` also covers the LinkedIn DMA card.
      const content = mainWindow.locator(
        '[data-testid="page-settings-integrations-panel"]'
      );
      for (const id of ['gmail', 'linkedin', 'calendar', 'outlook']) {
        await expect(content.locator(`[data-testid^="${id}-"]`)).toHaveCount(0);
      }

      // Off macOS no source is left, so the "Connected services" card is not
      // rendered at all; on macOS it holds Apple Contacts only.
      const panel = mainWindow.locator('[data-testid="integrations-panel"]');
      if (platform !== 'darwin') {
        await expect(panel).toHaveCount(0);
        return;
      }
      await expect(panel).toBeVisible();
      await expect(
        panel.locator(
          '[data-testid="macContacts-integration-card"], [data-testid="macContacts-connected-card"]'
        )
      ).toHaveCount(1);
    });
  }

  test('MCP access is consent-gated: enable toggle defaults to off', async ({
    mainWindow,
  }) => {
    const mcpSection = mainWindow.locator(
      '[data-testid="mcp-settings-section"]'
    );
    await expect(mcpSection).toBeVisible();

    // Fresh DB: the mcp_enabled setting has never been written and
    // MCPSettingsSection defaults to disabled — AI agent access to the
    // knowledge graph must be explicit opt-in (Story 32.6 consent gate).
    const enableToggle = mcpSection.locator(
      '[data-testid="mcp-enabled-toggle"]'
    );
    await expect(enableToggle).toBeVisible();
    await expect(enableToggle).toHaveAttribute('aria-checked', 'false');
    await expect(
      mcpSection.locator('[data-testid="mcp-status-badge"]')
    ).toHaveText('Disabled');
  });
});

/**
 * Epic 62 retro (findings 1, 8): in the running app the Gmail disclosure
 * could vanish before Allow, because the Settings page swapped its subtree
 * for a spinner whenever settings reloaded — and a reload re-fired on every
 * `t` identity change. A fresh DB has no consent record, so the first
 * Connect must disclose, and nothing may reach `gmail:startOAuth` until the
 * user answers with Allow.
 */
test.describe('Settings Gmail consent disclosure on a fresh DB @regression @settings @integrations', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  if (!isHiddenSource('gmail')) {
    test('an immediate Connect opens a disclosure that stays until answered', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);
      await electronApp.evaluate(async ({ ipcMain }) => {
        const counter = globalThis as unknown as StartOAuthCounter;
        counter.__gmailStartOAuthCalls = 0;
        ipcMain.removeHandler('gmail:startOAuth');
        ipcMain.handle('gmail:startOAuth', async () => {
          counter.__gmailStartOAuthCalls =
            (counter.__gmailStartOAuthCalls ?? 0) + 1;
          return {
            success: true,
            data: {
              auth_url: 'https://mock.invalid/oauth',
              state: 'mock-state',
              integration_id: 'mock-integration-id',
            },
          };
        });
      });

      const settings = new SettingsPage(mainWindow);
      await settings.navigate();
      await settings.assertLoaded();
      await settings.clickTab('integrations');
      // Immediately — no wait for the Gmail status to settle first.
      await settings.getConnectButton('gmail').click();

      const dialog = mainWindow.locator(
        '[data-testid="integration-consent-dialog"]'
      );
      await expect(dialog).toBeVisible({ timeout: 5_000 });
      await expect(
        dialog.locator(
          '[data-testid="integration-consent-data-access-accessed"]'
        )
      ).toBeVisible();
      await expect(
        dialog.locator(
          '[data-testid="integration-consent-data-access-not-accessed"]'
        )
      ).toBeVisible();
      const allow = dialog.locator('[data-testid="integration-consent-allow"]');
      await expect(allow).toBeEnabled();

      // The disclosure stays until answered: no reload may remount it away.
      await mainWindow.waitForTimeout(3_000);
      await expect(dialog).toBeVisible();
      await expect(allow).toBeEnabled();

      await dialog
        .locator('[data-testid="integration-consent-cancel"]')
        .click();
      await expect(dialog).toBeHidden({ timeout: 5_000 });

      const readStartOAuthCalls = () =>
        electronApp.evaluate(
          () =>
            (globalThis as unknown as StartOAuthCounter)
              .__gmailStartOAuthCalls ?? 0
        );
      expect(await readStartOAuthCalls()).toBe(0);

      // Positive control: the stub is the live handler, and Allow reaches it.
      await settings.getConnectButton('gmail').click();
      await expect(dialog).toBeVisible({ timeout: 5_000 });
      await expect(allow).toBeEnabled();
      await allow.click();
      await expect(dialog).toBeHidden({ timeout: 5_000 });
      await expect.poll(readStartOAuthCalls).toBe(1);
    });
  }
});
