/**
 * Company Detail Tests
 * Tests for the company detail view.
 * @tags @regression @company @detail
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
  const companyName = `DetailCo${timestamp}`;

  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  const nameInput = modal.locator('[data-testid="company-name-input"]');
  await nameInput.fill(companyName);

  const submitButton = modal.locator('[data-testid="company-modal-submit"]');
  await submitButton.click();

  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);

  // Navigate to the company
  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName, detailPage };
}

test.describe('Company Detail @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should display company detail page', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToCompany(mainWindow);
    await expect(detailPage.container).toBeVisible();
  });

  test('should show company information', async ({ mainWindow }) => {
    const { companyName, detailPage } =
      await createAndNavigateToCompany(mainWindow);

    // The company name should be visible somewhere on the detail page
    await expect(detailPage.container).toContainText(companyName);
  });

  test('should have action buttons', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToCompany(mainWindow);

    // Check for edit and delete action buttons
    const editButton = mainWindow.locator(
      '[data-testid="company-edit-button"]'
    );
    const deleteButton = mainWindow.locator(
      '[data-testid="company-delete-button"]'
    );

    await expect(editButton).toBeVisible();
    await expect(deleteButton).toBeVisible();
  });
});
