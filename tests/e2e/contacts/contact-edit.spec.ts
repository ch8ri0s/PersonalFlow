/**
 * Contact Edit Tests
 * Tests for editing contacts.
 * @tags @regression @contact @edit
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
  const firstName = `EditTest${timestamp}`;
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

test.describe('Contact Edit @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should open edit modal from detail page', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await detailPage.clickEdit();

    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Close for cleanup
    await mainWindow.keyboard.press('Escape');
  });

  test('should pre-fill form with existing data', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    await detailPage.clickEdit();

    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Check that first name and last name are pre-filled
    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();

    await expect(firstNameInput).toHaveValue(firstName);
    await expect(lastNameInput).toHaveValue(lastName);

    await mainWindow.keyboard.press('Escape');
  });

  test('should save edited fields', async ({ mainWindow }) => {
    const { firstName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    await detailPage.clickEdit();

    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Change the last name
    const timestamp = Date.now().toString().slice(-4);
    const newLastName = `Edited${timestamp}`;
    const lastNameInput = modal.locator('#lastName').first();
    await lastNameInput.clear();
    await lastNameInput.fill(newLastName);

    // Submit the edit
    const submitButton = modal
      .locator(
        'button[type="submit"], button:has-text("Update"), button:has-text("Save")'
      )
      .first();
    await submitButton.click();

    // Wait for modal to close
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Verify the name was updated in the header
    await detailPage.assertName(firstName, newLastName);
  });

  test('should cancel edit without saving', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    await detailPage.clickEdit();

    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Change the last name
    const lastNameInput = modal.locator('#lastName').first();
    await lastNameInput.clear();
    await lastNameInput.fill('ShouldNotSave');

    // Cancel instead of submitting
    const cancelButton = modal.locator('button:has-text("Cancel")').first();
    await cancelButton.click();

    await expect(modal).not.toBeVisible({ timeout: 5000 });

    // Verify original name is still displayed
    await detailPage.assertName(firstName, lastName);
  });
});
