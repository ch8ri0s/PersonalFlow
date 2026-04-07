/**
 * Company Delete Tests
 * Tests for deleting companies.
 * @tags @regression @company @delete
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
  const companyName = `DelCo${timestamp}`;

  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  const nameInput = modal.locator('[data-testid="company-name-input"]');
  await nameInput.fill(companyName);

  const submitButton = modal.locator('[data-testid="company-modal-submit"]');
  await submitButton.click();

  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);

  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName, detailPage };
}

test.describe('Company Delete @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should show delete confirmation', async ({ mainWindow }) => {
    const { detailPage } = await createAndNavigateToCompany(mainWindow);

    const deleteButton = mainWindow.locator(
      '[data-testid="company-delete-button"]'
    );
    await deleteButton.click();

    // Delete confirmation dialog should appear
    const deleteDialog = mainWindow.locator(
      '[data-testid="company-delete-dialog"]'
    );
    await expect(deleteDialog).toBeVisible({ timeout: 3000 });

    // Cancel to clean up
    const cancelButton = mainWindow.locator(
      '[data-testid="company-delete-cancel"]'
    );
    await cancelButton.click();
    await expect(deleteDialog).not.toBeVisible({ timeout: 5000 });
  });

  test('should delete company on confirm', async ({ mainWindow }) => {
    const { companyName, detailPage } =
      await createAndNavigateToCompany(mainWindow);

    const deleteButton = mainWindow.locator(
      '[data-testid="company-delete-button"]'
    );
    await deleteButton.click();

    const deleteDialog = mainWindow.locator(
      '[data-testid="company-delete-dialog"]'
    );
    await expect(deleteDialog).toBeVisible({ timeout: 3000 });

    const confirmButton = mainWindow.locator(
      '[data-testid="company-delete-confirm"]'
    );
    await confirmButton.click();

    // Wait for deletion to process
    await expect(deleteDialog).not.toBeVisible({ timeout: 10000 });
    await mainWindow.waitForTimeout(1000);

    // Navigate to companies list and verify the company is gone
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const row = companiesPage.getRow(companyName);
    await expect(row).not.toBeVisible({ timeout: 5000 });
  });

  test('should cancel delete', async ({ mainWindow }) => {
    const { companyName, detailPage } =
      await createAndNavigateToCompany(mainWindow);

    const deleteButton = mainWindow.locator(
      '[data-testid="company-delete-button"]'
    );
    await deleteButton.click();

    const deleteDialog = mainWindow.locator(
      '[data-testid="company-delete-dialog"]'
    );
    await expect(deleteDialog).toBeVisible({ timeout: 3000 });

    const cancelButton = mainWindow.locator(
      '[data-testid="company-delete-cancel"]'
    );
    await cancelButton.click();

    await expect(deleteDialog).not.toBeVisible({ timeout: 5000 });

    // Company should still be visible on the detail page
    await expect(detailPage.container).toContainText(companyName);
  });

  test('should handle orphan contacts dialog if applicable', async ({
    mainWindow,
  }) => {
    const { detailPage } = await createAndNavigateToCompany(mainWindow);

    const deleteButton = mainWindow.locator(
      '[data-testid="company-delete-button"]'
    );
    await deleteButton.click();

    // The delete dialog should appear
    const deleteDialog = mainWindow.locator(
      '[data-testid="company-delete-dialog"]'
    );
    await expect(deleteDialog).toBeVisible({ timeout: 3000 });

    // Check if an orphan dialog appears (it may not if there are no linked contacts)
    const orphansDialog = detailPage.deleteOrphansDialog;
    const hasOrphansDialog = await orphansDialog
      .isVisible({ timeout: 1000 })
      .catch(() => false);

    if (hasOrphansDialog) {
      // If orphan dialog appeared, verify it has confirm/cancel buttons
      await expect(detailPage.deleteOrphansConfirm).toBeVisible();
      await expect(detailPage.deleteOrphansCancel).toBeVisible();

      // Cancel the orphan dialog
      await detailPage.deleteOrphansCancel.click();
    } else {
      // No orphans — just cancel the delete dialog
      const cancelButton = mainWindow.locator(
        '[data-testid="company-delete-cancel"]'
      );
      await cancelButton.click();
    }

    // Ensure we are back to a stable state
    await mainWindow.waitForTimeout(500);
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();
  });
});
