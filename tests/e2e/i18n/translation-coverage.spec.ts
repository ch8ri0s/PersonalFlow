/**
 * Translation Coverage Tests
 * Verifies no raw i18n translation keys are visible to users.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import {
  scanForRawTranslationKeys,
  assertNoRawTranslationKeys,
} from '../helpers';
import {
  ContactsListPage,
  CompaniesListPage,
  SettingsPage,
  DuplicatesPage,
} from '../pages';

test.describe('Translation Coverage @regression @i18n', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should have no raw translation keys on contacts page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should have no raw translation keys on companies page', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should have no raw translation keys on settings page', async ({
    mainWindow,
  }) => {
    const settingsPage = new SettingsPage(mainWindow);
    await settingsPage.navigate();
    await settingsPage.assertLoaded();

    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should have no raw translation keys on duplicates page', async ({
    mainWindow,
  }) => {
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();

    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should have no raw translation keys on dashboard', async ({
    mainWindow,
  }) => {
    // Navigate to dashboard (default route)
    await mainWindow.evaluate(() => {
      window.location.hash = '#/dashboard';
    });
    await mainWindow.waitForTimeout(1000);

    // Wait for content to render
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 5000 });

    await assertNoRawTranslationKeys(mainWindow);
  });

  test('should have no raw translation keys in contact creation modal', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open the create contact modal. The create button is always rendered
    // on the contacts page (contacts/index.tsx:216, exercised by
    // contact-create.spec.ts), so assert it with an auto-waiting expect
    // rather than a zero-wait isVisible() snapshot — the snapshot races
    // React's render and would silently test.skip() this modal-i18n
    // coverage on a slow/CI run, masking untranslated strings.
    await expect(contactsPage.createButton).toBeVisible();

    await contactsPage.clickCreateContact();

    // Wait for modal to fully render
    const dialog = mainWindow.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();
    await mainWindow.waitForTimeout(500);

    // Scan the entire page (including the modal)
    const rawKeys = await scanForRawTranslationKeys(mainWindow);

    if (rawKeys.length > 0) {
      // Clean up before failing
      await mainWindow.keyboard.press('Escape');
      throw new Error(
        `Found ${rawKeys.length} raw i18n key(s) in contact creation modal:\n  ${rawKeys.join('\n  ')}`
      );
    }

    // Clean up
    await mainWindow.keyboard.press('Escape');
  });
});
