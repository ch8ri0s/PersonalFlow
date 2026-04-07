/**
 * Page Screenshot Visual Regression Tests
 * Captures baseline screenshots for major pages and compares on subsequent runs.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  DuplicatesPage,
} from '../pages';

test.describe('Page Screenshots @regression @visual', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should match screenshot for contacts list page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Wait for animations and data to settle
    await mainWindow.waitForTimeout(1000);

    await expect(mainWindow).toHaveScreenshot('contacts-list.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should match screenshot for companies list page', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await mainWindow.waitForTimeout(1000);

    await expect(mainWindow).toHaveScreenshot('companies-list.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should match screenshot for settings page', async ({ mainWindow }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    await mainWindow.waitForTimeout(1000);

    await expect(mainWindow).toHaveScreenshot('settings-page.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });

  test('should match screenshot for duplicates page', async ({
    mainWindow,
  }) => {
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();

    await mainWindow.waitForTimeout(1000);

    await expect(mainWindow).toHaveScreenshot('duplicates-page.png', {
      maxDiffPixelRatio: 0.01,
      timeout: 10_000,
    });
  });
});
