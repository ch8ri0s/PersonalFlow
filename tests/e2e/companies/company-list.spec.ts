/**
 * Company List Tests
 * Tests for the companies list view.
 * @tags @regression @company @list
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
 * Helper: Create a company via the modal dialog.
 * Returns the company name used.
 */
async function createCompany(
  mainWindow: Page,
  companiesPage: CompaniesListPage,
  name: string,
  domain?: string
): Promise<string> {
  await companiesPage.clickCreateCompany();

  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  const nameInput = modal.locator('[data-testid="company-name-input"]');
  await nameInput.fill(name);

  if (domain) {
    const domainInput = modal.locator('[data-testid="company-domain-input"]');
    await domainInput.fill(domain);
  }

  const submitButton = modal.locator('[data-testid="company-modal-submit"]');
  await submitButton.click();

  // Wait for modal to close
  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);

  return name;
}

test.describe('Company List @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should display the companies list page', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await expect(companiesPage.container).toBeVisible();
  });

  test('should show create company button', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    await expect(companiesPage.createButton).toBeVisible();
  });

  test('should display company table', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    await createCompany(mainWindow, companiesPage, `ListTestCo${timestamp}`);

    await expect(companiesPage.table).toBeVisible();
    const rowCount = await companiesPage.getRowCount();
    expect(rowCount).toBeGreaterThan(0);
  });

  test('should navigate to company detail on row click', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const companyName = `NavTestCo${timestamp}`;
    await createCompany(mainWindow, companiesPage, companyName);

    await companiesPage.clickCompany(companyName);

    const detailPage = new CompanyDetailPage(mainWindow);
    await detailPage.assertLoaded();
  });
});
