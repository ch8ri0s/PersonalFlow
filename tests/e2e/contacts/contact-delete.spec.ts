/**
 * Contact Delete Tests
 * Tests for deleting contacts.
 * @tags @regression @contact @delete
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage, ContactDetailPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Helper: Create a contact and navigate to its detail page.
 */
async function createAndNavigateToContact(mainWindow: Page): Promise<{
  firstName: string;
  lastName: string;
  detailPage: ContactDetailPage;
}> {
  const contactsPage = new ContactsListPage(mainWindow);
  await contactsPage.navigate();
  await contactsPage.assertLoaded();

  const timestamp = Date.now().toString().slice(-6);
  const firstName = `DelTest${timestamp}`;
  const lastName = `Contact${timestamp}`;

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

  await contactsPage.clickContact(`${firstName} ${lastName}`);

  const detailPage = new ContactDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { firstName, lastName, detailPage };
}

test.describe('Contact Delete @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should show delete confirmation dialog', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await detailPage.deleteButton.click();

    await expect(detailPage.deleteDialog).toBeVisible({ timeout: 3000 });

    // Cancel to clean up
    await detailPage.deleteCancelButton.click();
    await expect(detailPage.deleteDialog).not.toBeVisible({ timeout: 5000 });
  });

  test('should delete contact on confirm', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    // Delete the contact
    await detailPage.deleteContact();

    // After deletion, we should be back on the contacts list
    // (or the contact should no longer be accessible)
    await mainWindow.waitForTimeout(1000);

    // Navigate to contacts list to verify
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // The deleted contact should not be visible in the list
    const row = contactsPage.getRow(`${firstName} ${lastName}`);
    await expect(row).not.toBeVisible({ timeout: 5000 });
  });

  test('should cancel delete and keep contact', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    // Open delete dialog and cancel
    await detailPage.cancelDelete();

    // Contact should still be visible in the detail page
    await detailPage.assertLoaded();
    await detailPage.assertName(firstName, lastName);
  });

  test('should navigate back to list after deletion', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await detailPage.deleteContact();

    // After deletion, the app should navigate away from the detail page
    // Either back to the contacts list or show a "not found" state
    await mainWindow.waitForTimeout(2000);

    // Check we are no longer on a contact detail page, or we got redirected
    const contactsListContainer = mainWindow.locator(
      '[data-testid="page-contacts"], [data-testid="contact-detail-not-found"]'
    );
    await expect(contactsListContainer.first()).toBeVisible({ timeout: 10000 });
  });
});
