/**
 * Contact Lifecycle Tests
 * Full lifecycle: create -> view -> edit -> verify edit -> delete -> verify deleted.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, ContactDetailPage } from '../pages';
import { submitMultiStepModal } from '../helpers/modal';

test.describe('Contact Lifecycle @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should complete the full contact lifecycle', async ({ mainWindow }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    const detailPage = new ContactDetailPage(mainWindow);

    const uniqueId = Date.now().toString().slice(-6);
    const firstName = `Lifecycle${uniqueId}`;
    const lastName = 'TestUser';
    const updatedFirstName = `Updated${uniqueId}`;

    // ── Step 1: Create ────────────────────────────────────────────
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await contactsPage.clickCreateContact();

    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    const firstNameField = modal
      .locator(
        '#firstName, input[name="firstName"], input[placeholder*="First" i]'
      )
      .first();
    const lastNameField = modal
      .locator(
        '#lastName, input[name="lastName"], input[placeholder*="Last" i]'
      )
      .first();

    await firstNameField.fill(firstName);
    await lastNameField.fill(lastName);
    // Guard against a lost fill (autofocus/remount race): a blank required
    // field leaves the wizard submit disabled and times out downstream with
    // a misleading "element is not stable" click log (seen on CI 2026-08-09).
    await expect(firstNameField).toHaveValue(firstName);
    await expect(lastNameField).toHaveValue(lastName);

    // Advance through wizard steps (condition-based waits, asserts the
    // modal closed at the end)
    await submitMultiStepModal(mainWindow, modal, { maxSteps: 6 });

    // ── Step 2: View ──────────────────────────────────────────────
    // Verify contact appears in the list
    await expect(
      mainWindow.locator(`text=${firstName} ${lastName}`)
    ).toBeVisible({ timeout: 5000 });

    // Click on the contact to view details
    await contactsPage.clickContact(`${firstName}`);
    await detailPage.assertLoaded();
    await detailPage.assertName(firstName, lastName);

    // ── Step 3: Edit ──────────────────────────────────────────────
    await detailPage.clickEdit();

    const editModal = mainWindow.locator(
      '[data-testid="contact-modal-dialog"]'
    );
    await expect(editModal).toBeVisible();

    const editFirstNameField = editModal
      .locator(
        '#firstName, input[name="firstName"], input[placeholder*="First" i]'
      )
      .first();

    await editFirstNameField.clear();
    await editFirstNameField.fill(updatedFirstName);
    await expect(editFirstNameField).toHaveValue(updatedFirstName);

    // Save the edit — advance through wizard (asserts the modal closed)
    await submitMultiStepModal(mainWindow, editModal, { maxSteps: 6 });

    // ── Step 4: Verify Edit ───────────────────────────────────────
    // The detail page should reflect the updated name
    await detailPage.assertName(updatedFirstName, lastName);

    // ── Step 5: Delete ────────────────────────────────────────────
    await detailPage.deleteContact();

    // ── Step 6: Verify Deleted ────────────────────────────────────
    // Should be back on the contacts list (or an appropriate page)
    await mainWindow.waitForTimeout(2000);

    // Navigate to contacts to confirm deletion
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // The deleted contact should no longer appear
    const deletedRow = contactsPage.getRow(updatedFirstName);
    await expect(deletedRow).toHaveCount(0, { timeout: 5000 });
  });
});
