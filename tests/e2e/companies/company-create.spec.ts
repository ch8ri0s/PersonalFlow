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

    // The domain must actually be persisted and displayed — the companies
    // table NameCell renders it as the row subtitle
    // (virtualized-companies-table-domain-*). Sole domain-field coverage.
    const row = companiesPage.getRow(companyName);
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText(domain);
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

  test('should accept special characters in company name and render them escaped', async ({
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

    // The companyFormSchema name rule is min(1)/max(255) with no character
    // pattern, so the XSS-shaped name is ACCEPTED: the modal closes and the
    // company is created. React escapes on render, so the row must show the
    // literal string (never execute it).
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    const row = companiesPage.getRow(BOUNDARY_VALUES.specialChars);
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText(BOUNDARY_VALUES.specialChars);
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
