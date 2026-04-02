/**
 * Contact Search Tests
 * Tests for search functionality on the contacts list.
 * @tags @regression @contact @search
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage } from '../pages';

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

  for (let step = 0; step < 5; step++) {
    const isModalVisible = await modal.isVisible().catch(() => false);
    if (!isModalVisible) break;
    const btn = modal
      .locator(
        'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
      )
      .first();
    const isVisible = await btn.isVisible().catch(() => false);
    if (isVisible) {
      await btn.click();
      await mainWindow.waitForTimeout(1000);
    } else {
      break;
    }
  }
  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);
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

  test('should clear search and show all contacts', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Get initial row count
    const initialCount = await contactsPage.getRowCount();

    // Search for something specific
    await contactsPage.search('zzzzuniquenomatch');
    await mainWindow.waitForTimeout(1000);

    // Clear the search
    await contactsPage.clearSearch();
    await mainWindow.waitForTimeout(1000);

    // Row count should return to at least the initial count
    const restoredCount = await contactsPage.getRowCount();
    expect(restoredCount).toBeGreaterThanOrEqual(initialCount);
  });

  test('should show no results for non-matching query', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Search for a string that should not match any contact
    await contactsPage.search(`ZZZNoMatch${Date.now()}`);
    await mainWindow.waitForTimeout(1500);

    // Row count should be 0 or there should be an empty state
    const rowCount = await contactsPage.getRowCount();
    expect(rowCount).toBe(0);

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

    // Type incrementally
    await contactsPage.search(firstName.substring(0, 3));
    await mainWindow.waitForTimeout(1500);

    // Should have some results
    const partialCount = await contactsPage.getRowCount();

    // Now type the full name
    await contactsPage.search(firstName);
    await mainWindow.waitForTimeout(1500);

    // Should have equal or fewer results (more specific query)
    const fullCount = await contactsPage.getRowCount();
    expect(fullCount).toBeLessThanOrEqual(partialCount);

    // The specific contact should be in the results
    const row = contactsPage.getRow(firstName);
    await expect(row).toBeVisible({ timeout: 5000 });

    await contactsPage.clearSearch();
  });
});
