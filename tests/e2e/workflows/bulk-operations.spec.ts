/**
 * Bulk Operations Tests
 * Verifies selection and bulk actions on the contacts list.
 *
 * Design note (2026-04-07): the previous version of this file used
 * `[data-testid="page-contacts-table"] input[type="checkbox"]`, which
 * matched zero elements because (a) `page-contacts-table` is dropped
 * by VirtualizedContactTable and (b) the real per-row checkbox testids
 * are `virtualized-contact-table-select-{uuid}`. Combined with
 * `if (checkboxCount > 0)` guards and no seeded data, every assertion
 * was a silent no-op. This rewrite wires seedMinimal, uses the real
 * row checkbox testids, and makes all assertions mandatory.
 *
 * The row checkboxes are plain `<input type="checkbox">` elements —
 * use Playwright's `toBeChecked()` matcher, NOT aria-checked.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Locator, Page } from '@playwright/test';
import { ContactsListPage } from '../pages';
import { seedMinimal } from '../helpers/seeders';

const ROW_SELECT_PREFIX = 'virtualized-contact-table-select-';
const SELECT_ALL_TESTID = 'virtualized-contact-table-select-all';

/**
 * Returns a locator matching every per-row checkbox but NOT the header
 * select-all checkbox. Uses a single CSS selector with attribute
 * prefix match + `:not([data-testid="...-all"])` negation, because
 * chained Playwright locators mean "descendant" not "same element with
 * additional filter."
 *
 * Testid structure:
 *   virtualized-contact-table-select-{uuid-or-"all"}
 */
function rowCheckboxes(window: Page): Locator {
  return window.locator(
    `[data-testid^="${ROW_SELECT_PREFIX}"]:not([data-testid="${SELECT_ALL_TESTID}"])`
  );
}

test.describe('Bulk Operations @regression @workflows', () => {
  let contactsPage: ContactsListPage;

  test.beforeEach(async ({ mainWindow }) => {
    // Seed 10 contacts via IPC so bulk selection has something to act on.
    await seedMinimal(mainWindow);
    contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should select multiple contacts', async ({ mainWindow }) => {
    const checkboxes = rowCheckboxes(mainWindow);

    // With seedMinimal there are exactly 10 rows, so exactly 10 row
    // checkboxes (excluding the select-all header).
    await expect(checkboxes).toHaveCount(10);

    await checkboxes.first().check();
    await expect(checkboxes.first()).toBeChecked();

    await checkboxes.nth(1).check();
    await expect(checkboxes.nth(1)).toBeChecked();
    await expect(checkboxes.first()).toBeChecked();
  });

  test('should show bulk action toolbar when contacts selected', async ({
    mainWindow,
  }) => {
    const bulkToolbar = mainWindow.locator(
      '[data-testid="bulk-actions-toolbar"]'
    );
    const checkboxes = rowCheckboxes(mainWindow);

    // Toolbar must be hidden before any selection.
    await expect(bulkToolbar).toHaveCount(0);

    await checkboxes.first().check();
    await expect(checkboxes.first()).toBeChecked();

    await expect(bulkToolbar).toBeVisible({ timeout: 5000 });
  });

  test('should deselect all contacts', async ({ mainWindow }) => {
    const checkboxes = rowCheckboxes(mainWindow);

    await checkboxes.first().check();
    await expect(checkboxes.first()).toBeChecked();

    await checkboxes.first().uncheck();
    await expect(checkboxes.first()).not.toBeChecked();

    // Bulk toolbar must disappear once nothing is selected.
    const bulkToolbar = mainWindow.locator(
      '[data-testid="bulk-actions-toolbar"]'
    );
    await expect(bulkToolbar).toHaveCount(0);
  });
});
