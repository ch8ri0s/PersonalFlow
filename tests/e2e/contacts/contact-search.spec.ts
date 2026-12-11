/**
 * Contact Search Tests
 * Tests for search functionality on the contacts list.
 * @tags @regression @contact @search
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage } from '../pages';
import { submitMultiStepModal } from '../helpers';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Helper: Create a contact with a unique, searchable name.
 */
async function createSearchableContact(
  mainWindow: Page,
  contactsPage: ContactsListPage,
  firstName: string,
  lastName: string
): Promise<void> {
  await contactsPage.clickCreateContact();
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();

  await modal.locator('#firstName').first().fill(firstName);
  await modal.locator('#lastName').first().fill(lastName);

  await submitMultiStepModal(mainWindow, modal);
}

test.describe('Contact Search @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should search contacts by name', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const uniqueFirstName = `Srch${timestamp}`;
    const lastName = `Findable${timestamp}`;

    // Create a contact with a unique name
    await createSearchableContact(
      mainWindow,
      contactsPage,
      uniqueFirstName,
      lastName
    );

    // Search for the unique name
    await contactsPage.search(uniqueFirstName);

    // The contact should appear in results
    const row = contactsPage.getRow(uniqueFirstName);
    await expect(row).toBeVisible({ timeout: 10000 });

    await contactsPage.clearSearch();
  });

  test('should clear search and restore the full contact list', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Seed one contact so the initial count is meaningfully non-zero
    // (the worker fixture resets the DB before each test).
    const timestamp = Date.now().toString().slice(-6);
    const seededFirstName = `ClearSrch${timestamp}`;
    await createSearchableContact(
      mainWindow,
      contactsPage,
      seededFirstName,
      `Restore${timestamp}`
    );

    // Wait for the async list refresh to land before taking the baseline
    await expect(contactsPage.getRow(seededFirstName)).toBeVisible({
      timeout: 10000,
    });
    const initialCount = await contactsPage.getRowCount();
    expect(initialCount).toBeGreaterThan(0);

    // A no-match query must yield exactly zero rows
    await contactsPage.search('zzzzuniquenomatch', {
      expectedChange: (count) => count === 0,
    });
    expect(await contactsPage.getRowCount()).toBe(0);

    // Clearing the search must restore exactly the initial count
    await contactsPage.clearSearch({
      expectedChange: (count) => count === initialCount,
    });
    expect(await contactsPage.getRowCount()).toBe(initialCount);
  });

  test('should show no results for non-matching query', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // A search miss is only meaningful with at least one contact: with none,
    // the page offers the ways in (`empty-choices`, Story 90.8) instead of the
    // table and its search box.
    const timestamp = Date.now().toString().slice(-6);
    await createSearchableContact(
      mainWindow,
      contactsPage,
      `NoMatchSeed${timestamp}`,
      `Present${timestamp}`
    );

    // Search for a string that should not match any contact
    await contactsPage.search(`ZZZNoMatch${Date.now()}`);

    // Row count should be 0 or there should be an empty state
    const rowCount = await contactsPage.getRowCount();
    expect(rowCount).toBe(0);
    // ...and the table keeps its own message rather than the ways in.
    await expect(mainWindow.getByTestId('empty-choices')).toHaveCount(0);

    await contactsPage.clearSearch();
  });

  test('should update results as search text changes', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const firstName = `DynSrch${timestamp}`;
    const lastName = `Typing${timestamp}`;

    // Create a contact
    await createSearchableContact(
      mainWindow,
      contactsPage,
      firstName,
      lastName
    );

    // The search box queries the full-text index, which prefix-matches each
    // typed word (`"dyn"*`, see FullTextSearchService.sanitizeFtsQuery). Pin
    // the incremental narrowing behavior: the contact is already visible at
    // the prefix stage, and the full unique name narrows to exactly that one
    // row.
    await contactsPage.search(firstName.substring(0, 3), {
      expectedChange: (count) => count >= 1,
    });
    await expect(contactsPage.getRow(firstName)).toBeVisible({
      timeout: 10000,
    });

    await contactsPage.search(firstName, {
      expectedChange: (count) => count === 1,
    });
    expect(await contactsPage.getRowCount()).toBe(1);
    await expect(contactsPage.getRow(firstName)).toBeVisible({
      timeout: 5000,
    });

    await contactsPage.clearSearch();
  });
});
