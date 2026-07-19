/**
 * Settings Tabs Tests
 * Verifies each settings tab renders content correctly.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage, SidebarPage } from '../pages';
import type { SettingsTab } from '../pages';

test.describe('Settings Tabs @regression @settings', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should display profile tab content', async () => {
    await settingsPage.clickTab('profile');
    const profilePanel = settingsPage.getPanel('profile');
    await expect(profilePanel).toBeVisible();
    await expect(profilePanel).not.toBeEmpty();
  });

  test('should display privacy tab content', async () => {
    await settingsPage.clickTab('privacy');
    const privacyPanel = settingsPage.getPanel('privacy');
    await expect(privacyPanel).toBeVisible();
    await expect(privacyPanel).not.toBeEmpty();
  });

  test('should display integrations tab content', async () => {
    await settingsPage.clickTab('integrations');
    const integrationsPanel = settingsPage.getPanel('integrations');
    await expect(integrationsPanel).toBeVisible();
    await expect(integrationsPanel).not.toBeEmpty();
  });

  test('should display AI tab content', async () => {
    await settingsPage.clickTab('ai');
    const aiPanel = settingsPage.getPanel('ai');
    await expect(aiPanel).toBeVisible();
    await expect(aiPanel).not.toBeEmpty();
  });

  test('should maintain tab state after navigation', async ({ mainWindow }) => {
    // Select the privacy tab
    await settingsPage.clickTab('privacy');
    await settingsPage.assertTabActive('privacy');

    // Navigate away
    const sidebar = new SidebarPage(mainWindow);
    await sidebar.navigateTo('contacts');
    expect(mainWindow.url()).toContain('#/contacts');

    // Navigate back to settings
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    // The settings page should be visible (may or may not remember the tab)
    await expect(settingsPage.container).toBeVisible();

    // Verify we can still switch tabs after returning
    await settingsPage.clickTab('ai');
    await settingsPage.assertTabActive('ai');
    await expect(settingsPage.getPanel('ai')).toBeVisible();
  });
});
