/**
 * Contact Detail Tests
 * Tests for the contact detail view.
 * @tags @regression @contact @detail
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
 * Returns the name used and the detail page object.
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
  const firstName = `DetailTest${timestamp}`;
  const lastName = `Contact${timestamp}`;

  // Create the contact
  await contactsPage.clickCreateContact();
  const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
  await expect(modal).toBeVisible();

  await modal.locator('#firstName').first().fill(firstName);
  await modal.locator('#lastName').first().fill(lastName);

  await submitMultiStepModal(mainWindow, modal);

  // Navigate to the contact
  await contactsPage.clickContact(`${firstName} ${lastName}`);

  const detailPage = new ContactDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { firstName, lastName, detailPage };
}

test.describe('Contact Detail @regression @contact', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should display contact detail page after clicking a contact', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);
    await expect(detailPage.container).toBeVisible();
  });

  test('should show contact name in header', async ({ mainWindow }) => {
    const { firstName, lastName, detailPage } =
      await createAndNavigateToContact(mainWindow);
    await detailPage.assertName(firstName, lastName);
  });

  test('should have information/company/notes tabs', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await expect(detailPage.informationTab).toBeVisible();
    await expect(detailPage.companyTab).toBeVisible();
    await expect(detailPage.notesTab).toBeVisible();
  });

  test('should switch between tabs', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    // The tab component uses plain ARIA attributes (aria-selected) on
    // `<button role="tab">`, not shadcn's `data-state="active"`. The
    // original assertion for `data-state` has been obsolete for however
    // long the tab component has been a native ARIA tablist.
    await detailPage.clickTab('company');
    await expect(detailPage.companyTab).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await detailPage.clickTab('notes');
    await expect(detailPage.notesTab).toHaveAttribute('aria-selected', 'true');

    await detailPage.clickTab('information');
    await expect(detailPage.informationTab).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  test('should have edit and delete buttons', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToContact(mainWindow);

    await expect(detailPage.editButton).toBeVisible();
    await expect(detailPage.deleteButton).toBeVisible();
  });
});
