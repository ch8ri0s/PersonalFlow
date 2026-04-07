/**
 * Company Create Tests
 * Tests for creating companies through the modal.
 * @tags @regression @company @create
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { CompaniesListPage } from '../pages';
import { BOUNDARY_VALUES } from '../helpers';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

test.describe('Company Create @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should create a company with name only', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const companyName = `NameOnly${timestamp}`;

    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await nameInput.fill(companyName);

    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();

    await expect(modal).not.toBeVisible({ timeout: 15000 });
  });

  test('should create a company with name and domain', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const companyName = `FullCo${timestamp}`;
    const domain = `https://fullco${timestamp}.example.com`;

    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await nameInput.fill(companyName);

    const domainInput = modal.locator('[data-testid="company-domain-input"]');
    await domainInput.fill(domain);

    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();

    await expect(modal).not.toBeVisible({ timeout: 15000 });
  });

  test('should show validation for empty name', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    // Try to submit without a name
    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();
    await mainWindow.waitForTimeout(500);

    // Modal should remain open with a validation error
    await expect(modal).toBeVisible();

    // The name input should show an error state
    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await expect(nameInput).toHaveAttribute('aria-invalid', 'true');

    // Cancel to clean up
    const cancelButton = modal.locator('[data-testid="company-modal-cancel"]');
    await cancelButton.click();
  });

  test('should handle special characters in company name', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await nameInput.fill(BOUNDARY_VALUES.specialChars);

    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();
    await mainWindow.waitForTimeout(1000);

    // App should not crash — verify root is still present
    const root = mainWindow.locator('#root:not(:empty)');
    await expect(root).toBeVisible();

    // Cleanup: close modal if still open
    if (await modal.isVisible()) {
      const cancelButton = modal.locator(
        '[data-testid="company-modal-cancel"]'
      );
      await cancelButton.click();
    }
  });

  test('created company should appear in companies list', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const companyName = `VisibleCo${timestamp}`;

    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await nameInput.fill(companyName);

    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();

    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Wait for list to refresh
    await mainWindow.waitForTimeout(1000);

    // Verify the company appears in the list
    const row = companiesPage.getRow(companyName);
    await expect(row).toBeVisible({ timeout: 10000 });
  });
});
