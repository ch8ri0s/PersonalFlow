/**
 * Smoke Test: Contact CRUD
 * Verifies basic contact creation workflow works end-to-end.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import { submitMultiStepModal } from '../helpers';

test.describe('Contact CRUD @smoke', () => {
  test('should create a contact via the modal', async ({
    mainWindow,
    consoleMonitor,
    logCapture,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open create modal
    await contactsPage.clickCreateContact();

    // The contact modal should be visible
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Fill first name and last name (Step 1 of wizard)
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

    await firstNameField.fill('Smoke');
    await lastNameField.fill('TestContact');

    // Advance the (possibly multi-step) modal to completion — the shared
    // helper polls for step changes instead of sleeping between clicks and
    // asserts the modal closes at the end.
    await submitMultiStepModal(mainWindow, modal);

    // Verify contact appears in list
    await expect(mainWindow.locator('text=Smoke TestContact')).toBeVisible({
      timeout: 5000,
    });

    // No errors
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });
});
