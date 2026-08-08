/**
 * Company Edit Tests
 *
 * Rewritten 2026-08 (e2e audit): the header "Edit" button on the company
 * detail page is a stub — useCompanyDetail.handleEdit only shows a
 * "coming soon" toast (src/renderer/src/hooks/domain/useCompanyDetail.ts).
 * The REAL editing path is the InlineEditField fields on the Information
 * tab (CompanyInfoTab), which persist via kg:entity:update. The old tests
 * here waited for an edit modal that can never appear and silently fell
 * back to asserting #root visibility; they are replaced with tests that
 * drive the actual inline-edit flow.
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

  test('header edit button shows the coming-soon toast (no edit modal exists)', async ({
    mainWindow,
  }) => {
    await createAndNavigateToCompany(mainWindow);

    const editButton = mainWindow.locator(
      '[data-testid="company-edit-button"]'
    );
    await expect(editButton).toBeVisible();
    await editButton.click();

    // Pin the current product behavior: handleEdit is a TODO stub that
    // toasts "Edit functionality will be implemented soon". When the real
    // edit UI ships, this test must be replaced with coverage of it.
    await expect(
      mainWindow.getByText('Edit functionality will be implemented soon')
    ).toBeVisible({ timeout: 5000 });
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
