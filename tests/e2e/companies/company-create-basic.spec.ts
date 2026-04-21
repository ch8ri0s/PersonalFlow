/**
 * Company Create Basic — Registry journey: company-create-basic
 * Asserts a company can be created with required fields and appears in the list.
 * @tags @regression @company @create
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { CompaniesListPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

test.describe('company-create-basic @regression @company @create', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should create a company with required fields and appear in list', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const companyName = 'Acme Corp';

    // Open new-company modal
    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();

    // Fill required name field
    const nameInput = modal.locator('[data-testid="company-name-input"]');
    await nameInput.fill(companyName);

    // Save
    const submitButton = modal.locator('[data-testid="company-modal-submit"]');
    await submitButton.click();

    // Modal should close
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Wait for list to refresh and assert the company is visible
    await mainWindow.waitForTimeout(1000);
    const row = companiesPage.getRow(companyName);
    await expect(row).toBeVisible({ timeout: 10000 });
  });
});
