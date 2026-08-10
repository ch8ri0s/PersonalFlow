/**
 * Settings → Integrations Panel E2E Tests
 * Covers IntegrationsPanel, IntegrationCard, and LinkedInExtensionCard render assertions.
 * Tags: @regression @settings @integrations
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';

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
      linkedinCard.locator('[data-testid="linkedin-extension-connected-badge"]')
    ).not.toBeVisible();
  });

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
