/**
 * Contact Delete Tests
 * Tests for deleting contacts.
 * @tags @regression @contact @delete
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
  const firstName = `DelTest${timestamp}`;
  const lastName = `Contact${timestamp}`;

  await contactsPage.clickCreateContact();
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();

  await modal.locator('#firstName').first().fill(firstName);
  await modal.locator('#lastName').first().fill(lastName);

  await submitMultiStepModal(mainWindow, modal);

  await contactsPage.clickContact(`${firstName} ${lastName}`);

  const detailPage = new ContactDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { firstName, lastName, detailPage };
}

test.describe('Contact Delete @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should delete contact on confirm', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    // Delete the contact
    await detailPage.deleteContact();

    // After deletion, we should be back on the contacts list
    // (or the contact should no longer be accessible)
    await mainWindow.waitForTimeout(1000);

    // Navigate to contacts list to verify
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // The deleted contact should not be visible in the list
    const row = contactsPage.getRow(`${firstName} ${lastName}`);
    await expect(row).not.toBeVisible({ timeout: 5000 });
  });

  test('should cancel delete and keep contact', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    // Open delete dialog and cancel
    await detailPage.cancelDelete();

    // Contact should still be visible in the detail page
    await detailPage.assertLoaded();
    await detailPage.assertName(firstName, lastName);
  });

  test('should navigate back to the contacts list after deletion', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await detailPage.deleteContact();

    // The designed redirect (ContactDetail.handleDeleteConfirm) is an
    // unconditional navigate('/contacts') on successful delete — assert
    // the actual route, not an OR of possible pages.
    await expect(mainWindow).toHaveURL(/#\/contacts$/, { timeout: 10000 });
    await expect(
      mainWindow.locator('[data-testid="page-contacts"]')
    ).toBeVisible({ timeout: 10000 });
  });

  // PRODUCT BUG (found 2026-08-07 by adding this test): clicking Undo on the
  // delete toast does NOT restore the contact. Runtime evidence: after the
  // undo click the entity remains soft-deleted (kg.entity.get returns no
  // data), and the main process logged "Transaction rolled back due to error
  // {code: SQLITE_CORRUPT_VTAB}" during the restore attempt — the restore
  // UPDATE fires the entities_fts external-content triggers against a
  // drifted index (see memory: fts5-rebuild-before-bulk-delete-vec0-never-dml
  // — same failure class). The promised 10-30s undo window (CLAUDE.md) is
  // therefore user-visibly broken. Un-fixme when restore survives; the test
  // then pins the fix.
  test.fixme('should restore the contact when Undo is clicked on the delete toast', async ({
    mainWindow,
  }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);

    await detailPage.deleteContact();

    // Successful delete redirects to the list and shows a success toast
    // with an Undo action (10s window — UNDO_WINDOW_MS in useContactDelete).
    await expect(mainWindow).toHaveURL(/#\/contacts$/, { timeout: 10000 });
    const undoButton = mainWindow.locator('button[aria-label="Undo"]');
    await expect(undoButton).toBeVisible({ timeout: 5000 });
    await undoButton.click();

    // Undo restores the contact (kg restore flips is_current back); the
    // app stays on the contacts list, where the row must reappear.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.assertLoaded();
    const row = contactsPage.getRow(`${firstName} ${lastName}`);
    await expect(row).toBeVisible({ timeout: 10000 });
  });
});
