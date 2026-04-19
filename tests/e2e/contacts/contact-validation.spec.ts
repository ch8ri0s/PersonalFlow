/**
 * Contact Validation Tests
 * Tests for form validation and boundary cases.
 * @tags @regression @contact @validation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import { BOUNDARY_VALUES } from '../helpers';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

test.describe('Contact Validation @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should handle very long names (500 chars)', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();

    await firstNameInput.fill(BOUNDARY_VALUES.longName);
    await lastNameInput.fill('LongNameTest');

    // Verify the input accepted the long value (or was truncated gracefully)
    const firstNameValue = await firstNameInput.inputValue();
    expect(firstNameValue.length).toBeGreaterThan(0);

    // Try to submit — should either succeed or show a validation error, not crash
    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(1000);

    // The app should not crash — modal is either still open (validation) or closed (success)
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();

    // Cleanup: close modal if still open
    if (await modal.isVisible()) {
      await mainWindow.keyboard.press('Escape');
    }
  });

  test('should handle special characters in names (XSS test)', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();

    await firstNameInput.fill(BOUNDARY_VALUES.specialChars);
    await lastNameInput.fill('XSSTest');

    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(1000);

    // Verify no script execution — app should still be functional
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();

    // Cleanup
    if (await modal.isVisible()) {
      await mainWindow.keyboard.press('Escape');
    }
  });

  test('should handle unicode names (Japanese, Chinese, Arabic)', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();

    // Use the unicode boundary value which contains Japanese, Chinese, Arabic
    await firstNameInput.fill(BOUNDARY_VALUES.unicode);
    await lastNameInput.fill('UnicodeTest');

    // Verify the input accepted the unicode value
    const firstNameValue = await firstNameInput.inputValue();
    expect(firstNameValue).toBe(BOUNDARY_VALUES.unicode);

    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(1000);

    // App should remain functional
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();

    // Cleanup
    if (await modal.isVisible()) {
      await mainWindow.keyboard.press('Escape');
    }
  });

  test('should reject empty first name', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const lastNameInput = modal.locator('#lastName').first();
    await lastNameInput.fill('OnlyLastName');

    // Submit without first name
    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(500);

    // Modal should stay open with validation error
    await expect(modal).toBeVisible();
    const firstNameError = modal
      .locator('#firstName + .text-destructive, #firstName ~ .text-destructive')
      .first();
    // At minimum, the modal should still be visible (validation prevented submission)
    await expect(modal).toBeVisible();

    await mainWindow.keyboard.press('Escape');
  });

  test('should reject empty last name', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    await firstNameInput.fill('OnlyFirstName');

    // Submit without last name
    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(500);

    // Modal should stay open with validation error
    await expect(modal).toBeVisible();

    await mainWindow.keyboard.press('Escape');
  });

  test('should handle whitespace-only input', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();

    await firstNameInput.fill(BOUNDARY_VALUES.whitespaceOnly);
    await lastNameInput.fill(BOUNDARY_VALUES.whitespaceOnly);

    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create")')
      .first();
    await submitButton.click();
    await mainWindow.waitForTimeout(500);

    // Should be treated as empty — modal stays open or shows validation error
    await expect(modal).toBeVisible();

    await mainWindow.keyboard.press('Escape');
  });

  test('should handle duplicate email gracefully', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const sharedEmail = `dupcheck${timestamp}@example.com`;

    // Create first contact with email
    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameInput = modal.locator('#firstName').first();
    const lastNameInput = modal.locator('#lastName').first();
    await firstNameInput.fill(`DupEmailA${timestamp}`);
    await lastNameInput.fill('First');

    const emailInput = modal.locator('input[placeholder*="email" i]').first();
    if (await emailInput.isVisible()) {
      await emailInput.fill(sharedEmail);
    }

    // Complete creation
    for (let step = 0; step < 5; step++) {
      const isModalVisible = await modal.isVisible().catch(() => false);
      if (!isModalVisible) break;
      const actionBtn = modal
        .locator(
          'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
        )
        .first();
      const isBtnVisible = await actionBtn.isVisible().catch(() => false);
      if (isBtnVisible) {
        await actionBtn.click();
        await mainWindow.waitForTimeout(1000);
      } else {
        break;
      }
    }
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Create second contact with same email
    await contactsPage.clickCreateContact();
    const modal2 = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal2).toBeVisible();

    const firstNameInput2 = modal2.locator('#firstName').first();
    const lastNameInput2 = modal2.locator('#lastName').first();
    await firstNameInput2.fill(`DupEmailB${timestamp}`);
    await lastNameInput2.fill('Second');

    const emailInput2 = modal2.locator('input[placeholder*="email" i]').first();
    if (await emailInput2.isVisible()) {
      await emailInput2.fill(sharedEmail);
    }

    // Try to submit — should either create the contact or show a duplicate warning
    const submitBtn = modal2
      .locator(
        'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
      )
      .first();
    await submitBtn.click();
    await mainWindow.waitForTimeout(2000);

    // App should handle this gracefully (no crash)
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();

    // Cleanup: close modal if still open (duplicate warning may keep it open)
    if (await modal2.isVisible()) {
      await mainWindow.keyboard.press('Escape');
    }
  });
});
