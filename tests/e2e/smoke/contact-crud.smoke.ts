/**
 * Smoke Test: Contact CRUD
 * Verifies basic contact creation workflow works end-to-end.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';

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

    // Find and click Next/Create/Submit to advance through wizard
    // The modal may have multiple steps — click the primary action button
    const actionButton = modal
      .locator(
        'button[type="submit"], button:has-text("Next"), button:has-text("Create")'
      )
      .first();
    await actionButton.click();

    // If there are more wizard steps, keep clicking Next/Create
    // Wait briefly to see if modal closes or shows next step
    await mainWindow.waitForTimeout(1000);

    // Try to complete remaining steps if modal is still open
    for (let step = 0; step < 5; step++) {
      const isModalVisible = await modal.isVisible().catch(() => false);
      if (!isModalVisible) break;

      const nextBtn = modal
        .locator(
          'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
        )
        .first();
      const isBtnVisible = await nextBtn.isVisible().catch(() => false);
      if (isBtnVisible) {
        await nextBtn.click();
        await mainWindow.waitForTimeout(1000);
      } else {
        break;
      }
    }

    // Modal should eventually close
    await expect(modal).not.toBeVisible({ timeout: 15000 });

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
