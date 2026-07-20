/**
 * Contact List Tests
 * Tests for the contacts list view.
 * @tags @regression @contact @list
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage, ContactDetailPage } from '../pages';
import { submitMultiStepModal } from '../helpers';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Helper: Ensure at least one contact exists by creating one if needed.
 * Returns the name used.
 */
async function ensureContactExists(
  mainWindow: Page,
  contactsPage: ContactsListPage
): Promise<{ firstName: string; lastName: string }> {
  const timestamp = Date.now().toString().slice(-6);
  const firstName = `ListTest${timestamp}`;
  const lastName = `Contact${timestamp}`;

  await contactsPage.clickCreateContact();
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();

  await modal.locator('#firstName').first().fill(firstName);
  await modal.locator('#lastName').first().fill(lastName);

  await submitMultiStepModal(mainWindow, modal);

  return { firstName, lastName };
}

test.describe('Contact List @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should display the contacts list page', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await expect(contactsPage.container).toBeVisible();
  });

  test('should show create button', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await expect(contactsPage.createButton).toBeVisible();
  });

  test('should display contact table with rows', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Ensure at least one contact exists
    await ensureContactExists(mainWindow, contactsPage);

    await expect(contactsPage.table).toBeVisible();
    const rowCount = await contactsPage.getRowCount();
    expect(rowCount).toBeGreaterThan(0);
  });

  test('should navigate to contact detail on row click', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Create a contact to click on
    const { firstName, lastName } = await ensureContactExists(
      mainWindow,
      contactsPage
    );

    // Click the created contact
    await contactsPage.clickContact(`${firstName} ${lastName}`);

    // Verify we landed on the detail page
    const detailPage = new ContactDetailPage(mainWindow);
    await detailPage.assertLoaded();
  });
});
