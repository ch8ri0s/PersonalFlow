/**
 * Settings Page Tests
 * Verifies the settings page renders with all tabs.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import { SettingsPage } from '../pages';
import type { SettingsTab } from '../pages';

const ALL_TABS: SettingsTab[] = [
  'general',
  'profile',
  'privacy',
  'integrations',
  'ai',
];

test.describe('Settings Page @regression @settings', () => {
  let settingsPage: SettingsPage;

  test.beforeEach(async ({ mainWindow }) => {
    settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should display the settings page', async () => {
    await settingsPage.assertLoaded();
    await expect(settingsPage.container).toBeVisible();
  });

  test('should show all tab buttons', async () => {
    for (const tab of ALL_TABS) {
      const tabButton = settingsPage.getTab(tab);
      await expect(tabButton).toBeVisible();
    }
  });

  test('should default to general tab', async () => {
    await settingsPage.assertTabActive('general');
    await expect(settingsPage.getPanel('general')).toBeVisible();
  });

  test('should switch between tabs', async () => {
    for (const tab of ALL_TABS) {
      await settingsPage.clickTab(tab);
      await settingsPage.assertTabActive(tab);
      await expect(settingsPage.getPanel(tab)).toBeVisible();
    }
  });
});
