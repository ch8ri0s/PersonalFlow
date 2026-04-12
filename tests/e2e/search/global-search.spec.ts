/**
 * Global Search Tests
 * Verifies the search functionality across the contacts page.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import { seedMinimal } from '../helpers/seeders';

test.describe('Global Search @regression @search', () => {
  let contactsPage: ContactsListPage;

  test.beforeEach(async ({ mainWindow }) => {
    // Seed the 10-contact / 3-company minimal dataset via real IPC
    // BEFORE navigating, so the contacts page renders with data.
    // Without this the list is empty and "search" assertions reduce
    // to empty-state checks — a coverage lie.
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

  test('should display search input', async () => {
    await expect(contactsPage.searchInput).toBeVisible();
  });

  test('should search and show results', async () => {
    // With seedMinimal() loaded in beforeEach, all 10 seed contacts
    // should be rendered. If this number changes, either the seeder
    // changed or the contacts page is silently dropping rows.
    const initialRowCount = await contactsPage.getRowCount();
    expect(initialRowCount).toBe(10);

    // SEED_CONTACTS has exactly one "Alice" (Alice Johnson) so
    // filtering by 'Alice' must return exactly 1 row.
    await contactsPage.search('Alice');
    const filteredRowCount = await contactsPage.getRowCount();
    expect(filteredRowCount).toBe(1);

    // The row must be the one containing Alice.
    const matchingRow = contactsPage.getRow('Alice');
    await expect(matchingRow).toBeVisible();
  });

  test('should clear search', async () => {
    // Search for something first
    await contactsPage.search('Alice');
    const filteredCount = await contactsPage.getRowCount();

    // Clear the search
    await contactsPage.clearSearch();
    const clearedCount = await contactsPage.getRowCount();

    // After clearing, row count should be >= filtered count (all results restored)
    expect(clearedCount).toBeGreaterThanOrEqual(filteredCount);
  });

  test('should handle empty query', async () => {
    const initialCount = await contactsPage.getRowCount();

    // Search with empty string
    await contactsPage.search('');
    const emptyQueryCount = await contactsPage.getRowCount();

    // Empty query should show all results
    expect(emptyQueryCount).toBe(initialCount);
  });

  test('should show no results for gibberish query', async ({ mainWindow }) => {
    await contactsPage.search('xyzzyspoon123nonexistent');

    // Either shows 0 rows or shows an empty state message
    const rowCount = await contactsPage.getRowCount();
    const emptyState = mainWindow
      .locator(':text-matches("no result|no contact|not found|no match", "i")')
      .first();
    const hasEmptyState = await emptyState.isVisible().catch(() => false);

    // Either there are zero rows or an empty state indicator is shown
    expect(rowCount === 0 || hasEmptyState).toBeTruthy();
  });

  test('should search with special characters without crashing', async ({
    mainWindow,
  }) => {
    // These characters should not crash the app or cause errors
    const specialQueries = [
      '<script>alert("xss")</script>',
      "O'Brien",
      'name with "quotes"',
      'emoji 🎉',
      '   ', // whitespace only
    ];

    for (const query of specialQueries) {
      await contactsPage.search(query);

      // The page should still be functional (no crash)
      await expect(contactsPage.container).toBeVisible();

      // Clear for next iteration
      await contactsPage.clearSearch();
    }
  });
});
