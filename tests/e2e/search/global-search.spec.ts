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

  test('should search and show results', async () => {
    // With seedMinimal() loaded in beforeEach, all 10 seed contacts
    // should be rendered. If this number changes, either the seeder
    // changed or the contacts page is silently dropping rows.
    const initialRowCount = await contactsPage.getRowCount();
    expect(initialRowCount).toBe(10);

    // SEED_CONTACTS has exactly one "Alice" (Alice Johnson) so
    // filtering by 'Alice' must return exactly 1 row.
    await contactsPage.search('Alice', {
      expectedChange: (count) => count === 1,
    });
    const filteredRowCount = await contactsPage.getRowCount();
    expect(filteredRowCount).toBe(1);

    // The row must be the one containing Alice.
    const matchingRow = contactsPage.getRow('Alice');
    await expect(matchingRow).toBeVisible();
  });

  test('should clear search', async () => {
    // Search for something first — exactly one seeded Alice.
    await contactsPage.search('Alice', {
      expectedChange: (count) => count === 1,
    });
    expect(await contactsPage.getRowCount()).toBe(1);

    // Clear the search
    await contactsPage.clearSearch({
      expectedChange: (count) => count === 10,
    });

    // After clearing, ALL 10 seeded contacts must be restored — not
    // merely ">= filtered count", which would pass while rows were lost.
    expect(await contactsPage.getRowCount()).toBe(10);

    // Search input must be empty again.
    await expect(contactsPage.searchInput).toHaveValue('');
  });

  test('should show no results for gibberish query', async ({ mainWindow }) => {
    await contactsPage.search('xyzzyspoon123nonexistent', {
      expectedChange: (count) => count === 0,
    });

    // Zero rows AND the user-visible no-results message. NOTE: the message
    // asserted here is VirtualizedContactTable's built-in empty block — the
    // standalone SearchEmptyState component ([data-testid="search-empty-state"],
    // gated by showSearchEmptyState in contacts/index.tsx) never mounts in
    // this scenario at runtime (verified 2026-08); if that swap condition is
    // ever fixed/removed, keep asserting whichever presentation the user sees.
    expect(await contactsPage.getRowCount()).toBe(0);
    await expect(
      mainWindow.getByText('No results match your search')
    ).toBeVisible();
  });

  test('should search with special characters without crashing', async () => {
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
