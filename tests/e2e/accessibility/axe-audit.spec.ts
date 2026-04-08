/**
 * Axe-core Accessibility Audit Tests
 * Runs automated a11y audits on all major routes.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { auditAccessibility, assertNoCriticalA11yViolations } from '../helpers';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  DuplicatesPage,
  SidebarPage,
} from '../pages';

test.describe('Axe Accessibility Audit @regression @a11y', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should have no critical a11y violations on contacts page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'contacts'
    );

    // Log moderate/minor violations for awareness (but don't fail)
    if (violations.length > 0) {
      console.log(
        `[a11y] contacts: ${violations.length} non-critical violations found`
      );
    }
  });

  test('should have no critical a11y violations on companies page', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'companies'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] companies: ${violations.length} non-critical violations found`
      );
    }
  });

  test('should have no critical a11y violations on settings page', async ({
    mainWindow,
  }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'settings'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] settings: ${violations.length} non-critical violations found`
      );
    }
  });

  test('should have no critical a11y violations on duplicates page', async ({
    mainWindow,
  }) => {
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'duplicates'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] duplicates: ${violations.length} non-critical violations found`
      );
    }
  });

  test('should have no critical a11y violations on dashboard', async ({
    mainWindow,
  }) => {
    // Navigate to dashboard (default route)
    await mainWindow.evaluate(() => {
      window.location.hash = '#/dashboard';
    });
    await mainWindow.waitForTimeout(1000);

    const violations = await assertNoCriticalA11yViolations(
      mainWindow,
      'dashboard'
    );

    if (violations.length > 0) {
      console.log(
        `[a11y] dashboard: ${violations.length} non-critical violations found`
      );
    }
  });
});
