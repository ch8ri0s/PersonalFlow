/**
 * Contact Validation Tests
 * Tests for form validation and boundary cases.
 *
 * Trimmed 2026-07 (e2e audit phase 1): pure boundary-value acceptance
 * checks (long names, XSS/special chars, unicode, whitespace-only,
 * empty last name) were removed from here — they exercised the same
 * validateField()/validateContactForm() rules from contactValidation.ts
 * that a real Electron launch adds nothing to verify. Equivalent
 * coverage (including empty-first-name rejection) lives in
 * tests/unit/utils/contactValidation.test.ts, and the e2e path of a
 * validation error blocking submission is covered by
 * contact-create.spec.ts ("should show validation for empty required
 * fields").
 *
 * What stays here is duplicate-email handling, which round-trips
 * through the live backend duplicate-detection service (hash-based
 * exact-email match in ContactCreationWorkflow via the check_only
 * phase of contact:streamlined:create) and cannot be exercised by a
 * component/unit test.
 *
 * @tags @regression @contact @validation
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import { submitMultiStepModal } from '../helpers';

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

  // Fix landed: handleMergeSkip (and sibling submit paths) now route through
  // toBackendStreamlinedData, so "Create Anyway" passes backend Zod validation.
  test('duplicate email surfaces the merge dialog and Create Anyway creates both contacts', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const sharedEmail = `dupcheck${timestamp}@example.com`;
    const firstContactFirstName = `DupEmailA${timestamp}`;
    const secondContactFirstName = `DupEmailB${timestamp}`;

    // Create first contact with the email
    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    await modal.locator('#firstName').first().fill(firstContactFirstName);
    await modal.locator('#lastName').first().fill('First');

    const emailInput = modal.locator('input[placeholder*="email" i]').first();
    await expect(emailInput).toBeVisible();
    await emailInput.fill(sharedEmail);

    await submitMultiStepModal(mainWindow, modal);

    // Create second contact with the same email
    await contactsPage.clickCreateContact();
    const modal2 = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal2).toBeVisible();

    await modal2.locator('#firstName').first().fill(secondContactFirstName);
    await modal2.locator('#lastName').first().fill('Second');

    const emailInput2 = modal2.locator('input[placeholder*="email" i]').first();
    await expect(emailInput2).toBeVisible();
    await emailInput2.fill(sharedEmail);

    await modal2
      .locator(
        'button[type="submit"], button:has-text("Create Contact"), button:has-text("Create")'
      )
      .first()
      .click();

    // Deterministic product behavior: the exact-email hash match makes the
    // check_only phase of contact:streamlined:create return
    // requiresConfirmation + duplicates, and the renderer opens the
    // StreamlinedMergeDialog ("Merge Contacts") listing the first contact.
    const mergeDialog = mainWindow
      .locator('[role="dialog"]')
      .filter({ hasText: 'Merge Contacts' });
    await expect(mergeDialog).toBeVisible({ timeout: 10000 });
    await expect(mergeDialog).toContainText(firstContactFirstName);

    // Pin the "Create Anyway" branch: the second contact is created
    // despite the duplicate warning, and both contacts end up in the list.
    await mergeDialog.locator('button:has-text("Create Anyway")').click();

    await expect(mergeDialog).not.toBeVisible({ timeout: 15000 });
    await expect(modal2).not.toBeVisible({ timeout: 15000 });

    await expect(
      contactsPage.getRow(`${firstContactFirstName} First`)
    ).toBeVisible({ timeout: 10000 });
    await expect(
      contactsPage.getRow(`${secondContactFirstName} Second`)
    ).toBeVisible({ timeout: 10000 });
  });
});
