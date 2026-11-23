/**
 * Company Edit Tests
 *
 * The company detail page has no header "Edit" button: the stub that only
 * showed a "coming soon" toast was removed. Editing goes through the
 * InlineEditField fields on the Information tab (CompanyInfoTab), which
 * persist via kg:entity:update — that is the flow these tests drive.
 *
 * @tags @regression @company @edit
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { CompaniesListPage, CompanyDetailPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Helper: Create a company and navigate to its detail page.
 */
async function createAndNavigateToCompany(mainWindow: Page): Promise<{
  companyName: string;
  detailPage: CompanyDetailPage;
}> {
  const companiesPage = new CompaniesListPage(mainWindow);
  await companiesPage.navigate();
  await companiesPage.assertLoaded();

  const timestamp = Date.now().toString().slice(-6);
  const companyName = `EditCo${timestamp}`;

  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  const nameInput = modal.locator('[data-testid="company-name-input"]');
  await nameInput.fill(companyName);

  const submitButton = modal.locator('[data-testid="company-modal-submit"]');
  await submitButton.click();

  await expect(modal).not.toBeVisible({ timeout: 15000 });

  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName, detailPage };
}

/**
 * Helper: Set the company Location via the inline-edit field on the
 * Information tab (the default tab) and wait for the saved value to render.
 */
async function saveLocationInline(
  mainWindow: Page,
  value: string
): Promise<void> {
  const locationField = mainWindow.locator(
    '[data-testid="company-location-field"]'
  );
  await expect(locationField).toBeVisible({ timeout: 5000 });
  // Click-to-edit turns the display div into an input with the same testid
  await locationField.click();
  await locationField.fill(value);
  await mainWindow.keyboard.press('Enter');

  // Back in display mode, the saved value must render
  await expect(locationField).toContainText(value, { timeout: 10000 });
}

test.describe('Company Edit @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('has no header edit button; editing is inline only', async ({
    mainWindow,
  }) => {
    await createAndNavigateToCompany(mainWindow);

    // The inline field is the editing entry point...
    await expect(
      mainWindow.locator('[data-testid="company-location-field"]')
    ).toBeVisible({ timeout: 5000 });

    // ...and the stub header button must not come back without a real
    // edit UI behind it.
    await expect(
      mainWindow.locator('[data-testid="company-edit-button"]')
    ).toHaveCount(0);
  });

  test('should edit company location inline and save on Enter', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToCompany(mainWindow);

    const timestamp = Date.now().toString().slice(-4);
    const location = `Zurich HQ ${timestamp}`;

    await saveLocationInline(mainWindow, location);
    await expect(detailPage.container).toContainText(location);
  });

  test('should cancel inline edit with Escape without saving', async ({
    mainWindow,
  }) => {
    await createAndNavigateToCompany(mainWindow);

    // Seed a saved value first so cancel has something to NOT overwrite
    const timestamp = Date.now().toString().slice(-4);
    const savedLocation = `Original ${timestamp}`;
    await saveLocationInline(mainWindow, savedLocation);

    // Enter edit mode, type a NEW value, then cancel via Escape
    const locationField = mainWindow.locator(
      '[data-testid="company-location-field"]'
    );
    await locationField.click();
    await locationField.fill('ShouldNotSave');
    await mainWindow.keyboard.press('Escape');

    // The original value must still be displayed, the discarded one gone
    await expect(locationField).toContainText(savedLocation, {
      timeout: 5000,
    });
    await expect(locationField).not.toContainText('ShouldNotSave');
  });

  test('should persist inline edits after navigation', async ({
    mainWindow,
  }) => {
    const { companyName } = await createAndNavigateToCompany(mainWindow);

    const timestamp = Date.now().toString().slice(-4);
    const location = `Persisted ${timestamp}`;
    await saveLocationInline(mainWindow, location);

    // Navigate away to the companies list and back to the company
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    await companiesPage.clickCompany(companyName);

    const refreshedDetailPage = new CompanyDetailPage(mainWindow);
    await refreshedDetailPage.assertLoaded();

    // The saved location must be re-loaded from the backend
    await expect(
      mainWindow.locator('[data-testid="company-location-field"]')
    ).toContainText(location, { timeout: 10000 });
  });
});
