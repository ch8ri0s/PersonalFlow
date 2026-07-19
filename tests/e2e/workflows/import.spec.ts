/**
 * Import Workflow Tests
 *
 * Verifies that the CSV bulk-import feature is reachable from the
 * contacts page and renders its workflow UI. Story 10.1 post-review
 * rewrite (2026-04-09): replaces the previous conditional-flow tests
 * that silently passed against an imaginary import UI.
 *
 * Entry point: Contacts page → "Actions" menu → "Import Contacts"
 * navigates to `/import-contacts` (ImportContacts.tsx). The import
 * flow does NOT live in the sidebar — it's accessed from the
 * contacts page dropdown.
 *
 * What is covered:
 *   1. The Actions menu exists on the contacts page
 *   2. The "Import Contacts" menu item navigates to /import-contacts
 *   3. The import page renders with its step wizard visible
 *
 * What is NOT covered (deferred — requires file-picker mocking
 * and/or the file_content IPC path which is not yet exercised by
 * E2E fixtures):
 *   4. Full CSV upload → mapping → validation → execute flow,
 *      including post-import assertion that imported contacts have
 *      `has_email` and `works_at` graph relations (E2E regression
 *      guard for Story 10.1 C2 — currently verified only at the unit
 *      test level). This was previously tracked here as a
 *      `test.fixme` placeholder with an empty body; removed 2026-07
 *      (e2e audit phase 1) since a `test.fixme` never executes and
 *      the empty placeholder added no value. Needs either Playwright
 *      file-upload infrastructure hooked into CSVUploadZone's hidden
 *      `<input type="file">`, or a test-only path that posts
 *      pre-baked CSV content directly via the bulk-import:upload-csv
 *      IPC with `file_content` set — re-add as a real test when
 *      either lands.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';

test.describe('Import Workflow @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should expose Import Contacts in the contacts page actions menu', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open the Actions dropdown
    const actionsButton = mainWindow.locator(
      '[data-testid="contact-actions-menu-button"]'
    );
    await expect(actionsButton).toBeVisible();
    await actionsButton.click();

    // "Import Contacts" menu item must be visible
    const importItem = mainWindow.locator(
      '[data-testid="contact-actions-import-item"]'
    );
    await expect(importItem).toBeVisible();
  });

  test('should navigate to /import-contacts when the menu item is clicked', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow
      .locator('[data-testid="contact-actions-menu-button"]')
      .click();
    await mainWindow
      .locator('[data-testid="contact-actions-import-item"]')
      .click();

    // Hash URL is `file://.../dist/index.html#/import-contacts` — the
    // `#` is not preceded by a path separator so the glob `**/#/...`
    // does NOT match. Use a regex (see BasePage.clickNavLink).
    await mainWindow.waitForURL(/#\/import-contacts(\b|$)/, {
      timeout: 5000,
    });

    // The ImportContacts page container must be rendered
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts"]')
    ).toBeVisible();
  });

  test('should render the step wizard on the import page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow
      .locator('[data-testid="contact-actions-menu-button"]')
      .click();
    await mainWindow
      .locator('[data-testid="contact-actions-import-item"]')
      .click();
    await mainWindow.waitForURL(/#\/import-contacts(\b|$)/, {
      timeout: 5000,
    });

    // The step-wizard container and header are both rendered
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-header"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-steps-container"]')
    ).toBeVisible();

    // Back and History buttons are on the header
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-back-button"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-history-button"]')
    ).toBeVisible();
  });
});
