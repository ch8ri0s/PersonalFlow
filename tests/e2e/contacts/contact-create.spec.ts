/**
 * Contact Create Tests
 * Tests for creating contacts through the modal wizard.
 * @tags @regression @contact @create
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

  // Fill optional email — the form always renders one email row
  // (StreamlinedContactForm EmailSection), so the input must exist.
  if (options?.email) {
    const emailInput = modal.locator('input[placeholder*="email" i]').first();
    await expect(emailInput).toBeVisible();
    await emailInput.fill(options.email);
  }

  // Fill optional phone — same: one phone row always renders.
  if (options?.phone) {
    const phoneInput = modal.locator('input[placeholder*="phone" i]').first();
    await expect(phoneInput).toBeVisible();
    await phoneInput.fill(options.phone);
  }

  return modal;
}

test.describe('Contact Create @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should create a contact with all fields (name, email, phone) and persist email/phone', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const firstName = `CreateFull${timestamp}`;
    const lastName = `AllFields${timestamp}`;
    const email = `createfull${timestamp}@example.com`;
    const phone = '+14155552671';
    // US phones display as "+1 NXX NXX XXXX" in the detail view
    // (libphonenumber formatting, same as contact-edit.spec.ts).
    const formattedPhone = '+1 415 555 2671';

    await contactsPage.clickCreateContact();
    const modal = await fillContactModal(mainWindow, firstName, lastName, {
      email,
      phone,
    });
    await submitMultiStepModal(mainWindow, modal);

    // Open the created contact's detail page and assert the email and
    // phone values were actually persisted — this is the only create-path
    // coverage of email/phone persistence.
    await contactsPage.clickContact(`${firstName} ${lastName}`);
    const detailPage = new ContactDetailPage(mainWindow);
    await detailPage.assertLoaded();

    const emailsSection = mainWindow.locator(
      '[data-testid="contact-methods-list-emails-section"]'
    );
    await expect(emailsSection).toBeVisible({ timeout: 5000 });
    await expect(emailsSection.getByText(email)).toBeVisible();

    const phonesSection = mainWindow.locator(
      '[data-testid="contact-methods-list-phones-section"]'
    );
    await expect(phonesSection).toBeVisible({ timeout: 5000 });
    await expect(phonesSection.getByText(formattedPhone)).toBeVisible();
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
    await submitMultiStepModal(mainWindow, modal);

    // Verify contact is visible in the refreshed list
    const row = contactsPage.getRow(`${firstName} ${lastName}`);
    await expect(row).toBeVisible({ timeout: 10000 });
  });
});
