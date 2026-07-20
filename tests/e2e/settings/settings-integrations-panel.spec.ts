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

  test('integrations tab renders panel', async () => {
    // The tab click in beforeEach waits for the panel, so just assert both wrappers visible
    const tabPanel = settingsPage.getPanel('integrations');
    await expect(tabPanel).toBeVisible();

    const integrationsCard = settingsPage.page.locator(
      '[data-testid="integrations-panel"]'
    );
    await expect(integrationsCard).toBeVisible();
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

  test('LinkedIn extension card renders', async ({ mainWindow }) => {
    const linkedinCard = mainWindow.locator(
      '[data-testid="linkedin-integration-card"]'
    );
    await expect(linkedinCard).toBeVisible();
  });

  test('MCP settings section renders below integration cards', async ({
    mainWindow,
  }) => {
    const mcpSection = mainWindow.locator(
      '[data-testid="mcp-settings-section"]'
    );
    await expect(mcpSection).toBeVisible();
  });
});
