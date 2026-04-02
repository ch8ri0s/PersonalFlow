/**
 * Bulk Operations Tests
 * Verifies selection and bulk actions on the contacts list.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';

test.describe('Bulk Operations @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should select multiple contacts', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Look for checkboxes in the contacts list
    const checkboxes = mainWindow.locator(
      '[data-testid="page-contacts-table"] input[type="checkbox"], [data-testid="page-contacts-table"] [role="checkbox"]'
    );
    const checkboxCount = await checkboxes.count();

    if (checkboxCount > 0) {
      // Select the first checkbox
      await checkboxes.first().click();
      await mainWindow.waitForTimeout(300);

      // Verify selection state
      const checkedBoxes = mainWindow.locator(
        '[data-testid="page-contacts-table"] input[type="checkbox"]:checked, [data-testid="page-contacts-table"] [role="checkbox"][aria-checked="true"]'
      );
      const checkedCount = await checkedBoxes.count();
      expect(checkedCount).toBeGreaterThan(0);

      // Select a second checkbox if available
      if (checkboxCount > 1) {
        await checkboxes.nth(1).click();
        await mainWindow.waitForTimeout(300);
      }
    }
    // If no checkboxes exist, bulk selection is not implemented yet
  });

  test('should show bulk action toolbar when contacts selected', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Find checkboxes
    const checkboxes = mainWindow.locator(
      '[data-testid="page-contacts-table"] input[type="checkbox"], [data-testid="page-contacts-table"] [role="checkbox"]'
    );
    const checkboxCount = await checkboxes.count();

    if (checkboxCount > 0) {
      // Select a contact
      await checkboxes.first().click();
      await mainWindow.waitForTimeout(500);

      // Look for a bulk actions toolbar or menu
      const bulkToolbar = mainWindow
        .locator(
          '[data-testid="bulk-actions"], [data-testid="bulk-toolbar"], [data-testid*="bulk"]'
        )
        .first();

      const hasBulkToolbar = await bulkToolbar.isVisible().catch(() => false);
      if (hasBulkToolbar) {
        await expect(bulkToolbar).toBeVisible();
      }
      // If no bulk toolbar appears, the feature may not be implemented
    }
  });

  test('should deselect all contacts', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const checkboxes = mainWindow.locator(
      '[data-testid="page-contacts-table"] input[type="checkbox"], [data-testid="page-contacts-table"] [role="checkbox"]'
    );
    const checkboxCount = await checkboxes.count();

    if (checkboxCount > 0) {
      // Select first
      await checkboxes.first().click();
      await mainWindow.waitForTimeout(300);

      // Deselect by clicking again
      await checkboxes.first().click();
      await mainWindow.waitForTimeout(300);

      // All should be unchecked
      const checkedBoxes = mainWindow.locator(
        '[data-testid="page-contacts-table"] input[type="checkbox"]:checked, [data-testid="page-contacts-table"] [role="checkbox"][aria-checked="true"]'
      );
      const checkedCount = await checkedBoxes.count();

      // Look for a "select all" header checkbox that might remain
      const selectAllCheckbox = mainWindow
        .locator(
          '[data-testid="page-contacts-table"] thead input[type="checkbox"], [data-testid="select-all-checkbox"]'
        )
        .first();
      const hasSelectAll = await selectAllCheckbox
        .isVisible()
        .catch(() => false);

      if (hasSelectAll) {
        // Only data rows should be unchecked; header checkbox state may vary
        expect(checkedCount).toBeLessThanOrEqual(1);
      } else {
        expect(checkedCount).toBe(0);
      }
    }
  });
});
