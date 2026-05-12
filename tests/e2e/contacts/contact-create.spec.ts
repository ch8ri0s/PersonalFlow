/**
 * Contact Create Tests
 * Tests for creating contacts through the modal wizard.
 * @tags @regression @contact @create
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
 * Helper: Fill the contact creation modal with basic name fields.
 * Returns the modal locator for further interaction.
 */
async function fillContactModal(
  mainWindow: Page,
  firstName: string,
  lastName: string,
  options?: { email?: string; phone?: string }
) {
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();

  // Fill required name fields
  const firstNameInput = modal.locator('#firstName').first();
  const lastNameInput = modal.locator('#lastName').first();
  await firstNameInput.fill(firstName);
  await lastNameInput.fill(lastName);

  // Fill optional email
  if (options?.email) {
    const emailInput = modal.locator('input[placeholder*="email" i]').first();
    if (await emailInput.isVisible()) {
      await emailInput.fill(options.email);
    }
  }

  // Fill optional phone
  if (options?.phone) {
    const phoneInput = modal.locator('input[placeholder*="phone" i]').first();
    if (await phoneInput.isVisible()) {
      await phoneInput.fill(options.phone);
    }
  }

  return modal;
}

/**
 * Helper: Click through wizard steps until the modal closes.
 */
async function completeWizard(
  mainWindow: Page,
  modal: ReturnType<Page['locator']>,
  maxSteps = 5
) {
  for (let step = 0; step < maxSteps; step++) {
    const isModalVisible = await modal.isVisible().catch(() => false);
    if (!isModalVisible) break;

    const actionButton = modal
      .locator(
        'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
      )
      .first();
    const isButtonVisible = await actionButton.isVisible().catch(() => false);
    if (isButtonVisible) {
      await actionButton.click();
      await mainWindow.waitForTimeout(1000);
    } else {
      break;
    }
  }
}

test.describe('Contact Create @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should create a contact with first name and last name only', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const firstName = `CreateBasic${timestamp}`;
    const lastName = `TestUser${timestamp}`;

    await contactsPage.clickCreateContact();
    const modal = await fillContactModal(mainWindow, firstName, lastName);
    await completeWizard(mainWindow, modal);

    await expect(modal).not.toBeVisible({ timeout: 15000 });
  });

  test('should create a contact with all fields (name, email, phone)', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const firstName = `CreateFull${timestamp}`;
    const lastName = `AllFields${timestamp}`;

    await contactsPage.clickCreateContact();
    const modal = await fillContactModal(mainWindow, firstName, lastName, {
      email: `createfull${timestamp}@example.com`,
      phone: '+14155552671',
    });
    await completeWizard(mainWindow, modal);

    await expect(modal).not.toBeVisible({ timeout: 15000 });
  });

  test('should show validation for empty required fields', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Try to submit without filling anything
    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();

    // Validation errors should appear (modal should still be open)
    await mainWindow.waitForTimeout(500);
    await expect(modal).toBeVisible();

    // Check for validation error indicators (destructive class on inputs or error text)
    const validationErrors = modal.locator('.text-destructive');
    await expect(validationErrors.first()).toBeVisible({ timeout: 3000 });

    // Close modal via Escape
    await mainWindow.keyboard.press('Escape');
  });

  test('should close modal on cancel', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Click Cancel button
    const cancelButton = modal.locator('button:has-text("Cancel")').first();
    await cancelButton.click();

    await expect(modal).not.toBeVisible({ timeout: 5000 });
  });

  test('should close modal on escape key', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    await mainWindow.keyboard.press('Escape');

    await expect(modal).not.toBeVisible({ timeout: 5000 });
  });

  test('created contact should appear in the contacts list', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const firstName = `ListCheck${timestamp}`;
    const lastName = `Visible${timestamp}`;

    await contactsPage.clickCreateContact();
    const modal = await fillContactModal(mainWindow, firstName, lastName);
    await completeWizard(mainWindow, modal);
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Wait for list to refresh and verify contact is visible
    await mainWindow.waitForTimeout(1000);
    const row = contactsPage.getRow(`${firstName} ${lastName}`);
    await expect(row).toBeVisible({ timeout: 10000 });
  });
});
