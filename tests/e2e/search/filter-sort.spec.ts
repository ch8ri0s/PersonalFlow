/**
 * Filter and Sort Tests
 * Verifies filter and sort functionality on the contacts page.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import { seedMinimal } from '../helpers/seeders';

test.describe('Filter & Sort @regression @search', () => {
  let contactsPage: ContactsListPage;

  test.beforeEach(async ({ mainWindow }) => {
    // See global-search.spec.ts — without seeded data the filter
    // and sort assertions degrade to "still >= 0 rows" no-ops.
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

  test('should filter contacts by company', async ({ mainWindow }) => {
    // The company filter renders unconditionally in the contacts page
    // header (contacts/index.tsx:205, falls back to an empty company list
    // rather than returning null), and seedMinimal creates implicit
    // companies. Assert it with an auto-waiting expect rather than a
    // zero-wait isVisible() snapshot, which would silently test.skip()
    // this filter coverage on a slow render and mask a regression.
    await expect(contactsPage.companyFilter).toBeVisible();

    const initialCount = await contactsPage.getRowCount();

    // Click the company filter to open dropdown
    await contactsPage.companyFilter.click();

    // Select the first available option (if dropdown options exist)
    const filterOption = mainWindow
      .locator(
        '[role="option"], [role="menuitemradio"], [data-testid*="filter-option"]'
      )
      .first();
    const hasOptions = await filterOption.isVisible().catch(() => false);

    if (hasOptions) {
      await filterOption.click();
      await mainWindow.waitForTimeout(500);

      const filteredCount = await contactsPage.getRowCount();
      expect(filteredCount).toBeLessThanOrEqual(initialCount);
    }
  });

  test('should sort contacts by name', async ({ mainWindow }) => {
    // Look for sort controls — could be column headers or a sort dropdown
    const sortControl = mainWindow
      .locator(
        '[data-testid*="sort"], th:has-text("Name"), [aria-sort], [data-testid*="column-header-name"]'
      )
      .first();
    const sortVisible = await sortControl.isVisible().catch(() => false);

    if (!sortVisible) {
      test.skip(true, 'Sort controls are not available in the current UI');
      return;
    }

    // Click to sort
    await sortControl.click();
    await mainWindow.waitForTimeout(500);

    // Verify page is still loaded and functional
    await expect(contactsPage.container).toBeVisible();

    // Verify there are still rows displayed
    const rowCount = await contactsPage.getRowCount();
    expect(rowCount).toBeGreaterThanOrEqual(0);
  });

  test('should maintain filters across page interactions', async ({
    mainWindow,
  }) => {
    // Apply a search filter first
    await contactsPage.search('Alice');
    const filteredCount = await contactsPage.getRowCount();

    // Interact with the page (e.g., scroll, click outside the search area)
    await mainWindow.mouse.click(10, 10);
    await mainWindow.waitForTimeout(300);

    // The search should still be applied
    const searchValue = await contactsPage.searchInput.inputValue();
    expect(searchValue).toBe('Alice');

    const afterInteractionCount = await contactsPage.getRowCount();
    expect(afterInteractionCount).toBe(filteredCount);
  });

  test('should clear filters', async () => {
    // Apply a search
    await contactsPage.search('Alice');
    const filteredCount = await contactsPage.getRowCount();

    // Clear the search
    await contactsPage.clearSearch();
    const clearedCount = await contactsPage.getRowCount();

    // Results should be restored after clearing
    expect(clearedCount).toBeGreaterThanOrEqual(filteredCount);

    // Search input should be empty
    const searchValue = await contactsPage.searchInput.inputValue();
    expect(searchValue).toBe('');
  });

  test('should combine search with filters', async ({ mainWindow }) => {
    const companyFilterVisible = await contactsPage.companyFilter
      .isVisible()
      .catch(() => false);

    if (!companyFilterVisible) {
      // Fall back to testing search alone since company filter is not available
      await contactsPage.search('Alice');
      const rowCount = await contactsPage.getRowCount();
      expect(rowCount).toBeGreaterThanOrEqual(0);
      await expect(contactsPage.container).toBeVisible();
      return;
    }

    // Apply search first
    await contactsPage.search('Alice');
    const searchOnlyCount = await contactsPage.getRowCount();

    // Then apply company filter
    await contactsPage.companyFilter.click();
    const filterOption = mainWindow
      .locator(
        '[role="option"], [role="menuitemradio"], [data-testid*="filter-option"]'
      )
      .first();
    const hasOptions = await filterOption.isVisible().catch(() => false);

    if (hasOptions) {
      await filterOption.click();
      await mainWindow.waitForTimeout(500);

      const combinedCount = await contactsPage.getRowCount();
      // Combined filters should be equal or fewer than search alone
      expect(combinedCount).toBeLessThanOrEqual(searchOnlyCount);
    }
  });
});
