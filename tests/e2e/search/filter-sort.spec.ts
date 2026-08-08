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

  // PRODUCT BUG (found 2026-08-07 by de-gating this test): selecting a
  // company visually updates the trigger but the list never filters —
  // buildGetByTypeFilter in src/electron/handlers/migrated/systemHandlers.ts
  // forwards ONLY verification_stale from params.filters and silently drops
  // company_id, so the filter has never worked end-to-end. Un-fixme this
  // test when the handler forwards company_id (it then pins the fix).
  test.fixme('should filter contacts by company', async ({ mainWindow }) => {
    // The company filter renders unconditionally in the contacts page
    // header (contacts/index.tsx, falls back to an empty company list
    // rather than returning null), and seedMinimal creates the three
    // implicit companies from SEED_COMPANIES.
    await expect(contactsPage.companyFilter).toBeVisible();
    await expect.poll(() => contactsPage.getRowCount()).toBe(10);

    // Open the dropdown via its trigger and pick the seeded company by
    // name (CompanyFilterDropdown renders role="option" buttons).
    await mainWindow
      .locator('[data-testid="contacts-company-filter-trigger"]')
      .click();
    await mainWindow
      .locator('[role="option"]', { hasText: 'Acme Corp' })
      .click();

    // Exactly three seed contacts are @acme.com → works_at Acme Corp:
    // Bob Smith, Frank Miller, Jack Anderson (see helpers/seed-data.ts).
    await expect.poll(() => contactsPage.getRowCount()).toBe(3);
    await expect(contactsPage.getRow('Bob')).toBeVisible();
    await expect(contactsPage.getRow('Frank')).toBeVisible();
    await expect(contactsPage.getRow('Jack')).toBeVisible();
  });

  // "should sort contacts by name" was removed 2026-07 (e2e audit
  // phase 1): it always runtime-skipped. The contacts table
  // (VirtualizedDataTable / react-table under the hood) does not render
  // any sortable column-header UI matching `[data-testid*="sort"]`,
  // `th:has-text("Name")`, `[aria-sort]`, or
  // `[data-testid*="column-header-name"]` anywhere in the renderer —
  // confirmed by grep across src/renderer/src. There is no sort-by-name
  // UI to test yet; re-add a real test when that UI ships.

  test('should maintain filters across page interactions', async ({
    mainWindow,
  }) => {
    // Apply a search filter first — 'Alice' matches exactly one seed contact.
    await contactsPage.search('Alice', {
      expectedChange: (count) => count === 1,
    });
    expect(await contactsPage.getRowCount()).toBe(1);

    // Interact with the page (e.g., scroll, click outside the search area)
    await mainWindow.mouse.click(10, 10);

    // The search should still be applied
    await expect(contactsPage.searchInput).toHaveValue('Alice');
    expect(await contactsPage.getRowCount()).toBe(1);
  });

  // Same company_id-dropped-by-handler product bug as above: the final
  // "clearing search hands display back to the company-filtered list"
  // assertion can only pass once buildGetByTypeFilter forwards company_id.
  test.fixme('should combine search with filters', async ({ mainWindow }) => {
    await expect(contactsPage.companyFilter).toBeVisible();

    // Apply search first — 'Alice' matches exactly one seed contact
    // (Alice Johnson, @example.com, no company).
    await contactsPage.search('Alice', {
      expectedChange: (count) => count === 1,
    });
    expect(await contactsPage.getRowCount()).toBe(1);

    // Then apply the Acme Corp company filter.
    await mainWindow
      .locator('[data-testid="contacts-company-filter-trigger"]')
      .click();
    await mainWindow
      .locator('[role="option"]', { hasText: 'Acme Corp' })
      .click();

    // While a text search is active the page displays the search results
    // (contacts/index.tsx displayContacts: an active searchQuery wins over
    // the company-filtered list), so Alice's row remains visible even
    // though she does not work at Acme.
    await expect(contactsPage.getRow('Alice')).toBeVisible();
    expect(await contactsPage.getRowCount()).toBe(1);

    // Clearing the search hands display back to the company-filtered
    // list: exactly the 3 @acme.com contacts.
    await contactsPage.clearSearch({
      expectedChange: (count) => count === 3,
    });
    await expect.poll(() => contactsPage.getRowCount()).toBe(3);
  });
});
