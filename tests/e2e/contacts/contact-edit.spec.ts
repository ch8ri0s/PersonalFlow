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

  /**
   * Contact-method edit round-trip.
   *
   * Regression for a three-part backend bug where the edit path silently
   * no-op'd email deletes and dropped address edits:
   *   1. Hydration discarded the Email/Phone entity id, so the renderer
   *      round-tripped a synthetic "email-<idx>" id back into remove/update.
   *   2. transformContactToFrontend papered over the missing id with that
   *      fallback, hiding the problem.
   *   3. update_emails/update_phones only updated relation properties, so
   *      address/number edits were dropped.
   *
   * The original edit test only modified the last name, so it never
   * exercised the email/phone diffing path. This test does.
   */
  test('should add, edit, and delete emails atomically and persist the result', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    // First pass: seed the contact with a known starting email via the
    // edit modal — the "to-keep" one we will later rename, and the
    // "to-delete" one we will later remove.
    const timestamp = Date.now().toString().slice(-6);
    const keepEmail = `keep-${timestamp}@example.com`;
    const removeEmail = `remove-${timestamp}@example.com`;

    await detailPage.clickEdit();
    let modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // The form always renders at least one empty email row by default,
    // so we fill it and add a second.
    const firstEmailInput = modal
      .locator('input[placeholder*="email"], input[type="email"]')
      .first();
    await firstEmailInput.fill(keepEmail);
    await modal.locator('button:has-text("Add Email")').click();
    const secondEmailInput = modal
      .locator('input[placeholder*="email"], input[type="email"]')
      .nth(1);
    await secondEmailInput.fill(removeEmail);

    await modal
      .locator(
        'button[type="submit"], button:has-text("Update"), button:has-text("Save")'
      )
      .first()
      .click();
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Detail page should now show both emails.
    await expect(
      mainWindow.locator('[data-testid="contact-methods-list-emails-section"]')
    ).toBeVisible({ timeout: 5000 });
    await expect(
      mainWindow
        .locator('[data-testid="contact-methods-list-emails-section"]')
        .getByText(keepEmail)
    ).toBeVisible();
    await expect(
      mainWindow
        .locator('[data-testid="contact-methods-list-emails-section"]')
        .getByText(removeEmail)
    ).toBeVisible();

    // Second pass: delete `removeEmail`, rename `keepEmail`, and add a
    // new one. All three edits go through computeEmailDiff at once.
    const renamedEmail = `renamed-${timestamp}@example.com`;
    const newEmail = `added-${timestamp}@example.com`;

    await detailPage.clickEdit();
    modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Find the row with removeEmail by checking each input's current value,
    // then click its sibling remove button via XPath parent traversal.
    const emailInputs = modal.locator('input[placeholder*="email" i]');
    for (let i = 0; i < (await emailInputs.count()); i++) {
      if ((await emailInputs.nth(i).inputValue()) === removeEmail) {
        await emailInputs
          .nth(i)
          .locator('xpath=..')
          .locator('button[aria-label="Remove email"]')
          .click();
        break;
      }
    }

    // Rename the kept email in place.
    for (let i = 0; i < (await emailInputs.count()); i++) {
      if ((await emailInputs.nth(i).inputValue()) === keepEmail) {
        await emailInputs.nth(i).clear();
        await emailInputs.nth(i).fill(renamedEmail);
        break;
      }
    }

    // Add a brand-new email.
    await modal.locator('button:has-text("Add Email")').click();
    const newEmailInput = modal
      .locator('input[placeholder*="email"], input[type="email"]')
      .last();
    await newEmailInput.fill(newEmail);

    await modal
      .locator(
        'button[type="submit"], button:has-text("Update"), button:has-text("Save")'
      )
      .first()
      .click();
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Assert the detail page reflects EXACTLY the expected final state:
    // the renamed email and the new email are present, and the removed
    // email is truly gone. The pre-fix bug produced all three emails
    // (remove silently no-op'd + add succeeded), which this assertion
    // would catch.
    const emailsSection = mainWindow.locator(
      '[data-testid="contact-methods-list-emails-section"]'
    );
    await expect(emailsSection).toBeVisible();
    await expect(emailsSection.getByText(renamedEmail)).toBeVisible();
    await expect(emailsSection.getByText(newEmail)).toBeVisible();
    await expect(emailsSection.getByText(removeEmail)).toHaveCount(0);
    await expect(emailsSection.getByText(keepEmail)).toHaveCount(0);
  });

  test('should add, edit, and delete phones atomically and persist the result', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    // US phones display as "+1 NXX NXX XXXX" in the detail view (libphonenumber formatting)
    const fmt = (e164: string) =>
      e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '+1 $1 $2 $3');

    const timestamp = Date.now().toString().slice(-6);
    // Use distinctive trailing digits so substring matching cannot
    // accidentally match one phone for another.
    const keepPhone = `+1212456${timestamp.slice(-3)}1`;
    const removePhone = `+1212456${timestamp.slice(-3)}2`;

    await detailPage.clickEdit();
    let modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstPhoneInput = modal
      .locator('input[placeholder*="phone"], input[type="tel"]')
      .first();
    await firstPhoneInput.fill(keepPhone);
    await modal.locator('button:has-text("Add Phone")').click();
    const secondPhoneInput = modal
      .locator('input[placeholder*="phone"], input[type="tel"]')
      .nth(1);
    await secondPhoneInput.fill(removePhone);

    await modal
      .locator(
        'button[type="submit"], button:has-text("Update"), button:has-text("Save")'
      )
      .first()
      .click();
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    const phonesSection = mainWindow.locator(
      '[data-testid="contact-methods-list-phones-section"]'
    );
    await expect(phonesSection).toBeVisible({ timeout: 5000 });
    await expect(phonesSection.getByText(fmt(keepPhone))).toBeVisible();
    await expect(phonesSection.getByText(fmt(removePhone))).toBeVisible();

    const renamedPhone = `+1212456${timestamp.slice(-3)}3`;
    const newPhone = `+1212456${timestamp.slice(-3)}4`;

    await detailPage.clickEdit();
    modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const phoneInputs = modal.locator('input[placeholder*="phone" i]');
    for (let i = 0; i < (await phoneInputs.count()); i++) {
      if ((await phoneInputs.nth(i).inputValue()) === removePhone) {
        await phoneInputs
          .nth(i)
          .locator('xpath=..')
          .locator('button[aria-label="Remove phone"]')
          .click();
        break;
      }
    }

    for (let i = 0; i < (await phoneInputs.count()); i++) {
      if ((await phoneInputs.nth(i).inputValue()) === keepPhone) {
        await phoneInputs.nth(i).clear();
        await phoneInputs.nth(i).fill(renamedPhone);
        break;
      }
    }

    await modal.locator('button:has-text("Add Phone")').click();
    const newPhoneInput = modal
      .locator('input[placeholder*="phone"], input[type="tel"]')
      .last();
    await newPhoneInput.fill(newPhone);

    await modal
      .locator(
        'button[type="submit"], button:has-text("Update"), button:has-text("Save")'
      )
      .first()
      .click();
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    await expect(phonesSection).toBeVisible();
    await expect(phonesSection.getByText(fmt(renamedPhone))).toBeVisible();
    await expect(phonesSection.getByText(fmt(newPhone))).toBeVisible();
    await expect(phonesSection.getByText(fmt(removePhone))).toHaveCount(0);
    await expect(phonesSection.getByText(fmt(keepPhone))).toHaveCount(0);
  });
});
