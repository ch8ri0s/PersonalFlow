/**
 * Contact Validation Tests
 * Tests for form validation and boundary cases.
 *
 * Trimmed 2026-07 (e2e audit phase 1): pure boundary-value acceptance
 * checks (long names, XSS/special chars, unicode, whitespace-only,
 * empty last name) were removed from here — they exercised the same
 * validateField()/validateContactForm() rules from contactValidation.ts
 * that a real Electron launch adds nothing to verify. Equivalent
 * coverage (including the previously-untested unicode-rejection and
 * maxLength/pattern behavior) now lives in
 * tests/unit/utils/contactValidation.test.ts.
 *
 * What stays here are the two cases that need the real app: a
 * validation error actually blocking submission end-to-end (required
 * first name), and duplicate-email handling, which round-trips through
 * the live backend duplicate-detection service and cannot be exercised
 * by a component/unit test.
 *
 * @tags @regression @contact @validation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';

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
