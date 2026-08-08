/**
 * Settings Tabs Tests
 * Verifies settings tab-state behavior across navigation.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage, SidebarPage } from '../pages';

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

  test('tab selection resets to general after navigating away and back', async ({
    mainWindow,
  }) => {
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

    // The active tab lives in component-local state
    // (useSettingsLogic.ts: useState('general')), so leaving the settings
    // route unmounts the page and returning resets the selection to the
    // General tab. Pin that contract — if tab persistence ever ships,
    // update this assertion deliberately.
    await settingsPage.assertTabActive('general');

    // Tabs remain switchable after the round-trip.
    await settingsPage.clickTab('ai');
    await settingsPage.assertTabActive('ai');
    await expect(settingsPage.getPanel('ai')).toBeVisible();
  });
});
