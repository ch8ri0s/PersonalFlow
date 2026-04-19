/**
 * Contact Lifecycle Tests
 * Full lifecycle: create -> view -> edit -> verify edit -> delete -> verify deleted.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, ContactDetailPage } from '../pages';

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

    // Advance through wizard steps
    for (let step = 0; step < 6; step++) {
      const isModalVisible = await modal.isVisible().catch(() => false);
      if (!isModalVisible) break;

      const actionButton = modal
        .locator(
          'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
        )
        .first();
      const isBtnVisible = await actionButton.isVisible().catch(() => false);
      if (isBtnVisible) {
        await actionButton.click();
        await mainWindow.waitForTimeout(1000);
      } else {
        break;
      }
    }

    await expect(modal).not.toBeVisible({ timeout: 15000 });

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

    // Save the edit — advance through wizard
    for (let step = 0; step < 6; step++) {
      const isModalVisible = await editModal.isVisible().catch(() => false);
      if (!isModalVisible) break;

      const saveButton = editModal
        .locator(
          'button[type="submit"], button:has-text("Next"), button:has-text("Save"), button:has-text("Update")'
        )
        .first();
      const isBtnVisible = await saveButton.isVisible().catch(() => false);
      if (isBtnVisible) {
        await saveButton.click();
        await mainWindow.waitForTimeout(1000);
      } else {
        break;
      }
    }

    await expect(editModal).not.toBeVisible({ timeout: 15000 });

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
