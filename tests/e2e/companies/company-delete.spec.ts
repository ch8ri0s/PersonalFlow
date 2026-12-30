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

/**
 * Seed a company with a linked current employee via the contact-creation
 * workflow IPC (same pattern as seedCurrentEmployee in
 * company-contacts-tab.spec.ts): createContact with a company name upserts
 * the Company entity and creates the works_at relation.
 */
async function seedCompanyWithEmployee(
  mainWindow: Page,
  companyName: string
): Promise<void> {
  const result = await mainWindow.evaluate(
    async (name): Promise<{ ok: boolean; reason?: string }> => {
      const kg = (window as unknown as { kg?: any }).kg;
      if (!kg?.workflow?.createContact) {
        return {
          ok: false,
          reason: 'window.kg.workflow.createContact missing',
        };
      }
      try {
        const r = await kg.workflow.createContact({
          data: {
            first_name: 'Current',
            last_name: `Emp${Date.now().toString().slice(-4)}`,
            company: name,
          },
        });
        if (!r?.success || !r?.data?.contact?.id) {
          return {
            ok: false,
            reason: r?.error ?? 'createContact returned failure',
          };
        }
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    },
    companyName
  );

  if (!result.ok) {
    throw new Error(
      `seedCompanyWithEmployee: ${result.reason ?? 'unknown error'}`
    );
  }
}

/** Helper: create a company through the modal on the companies list. */
async function createCompanyViaModal(
  mainWindow: Page,
  companiesPage: CompaniesListPage,
  name: string
): Promise<void> {
  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await modal.locator('[data-testid="company-name-input"]').fill(name);
  await modal.locator('[data-testid="company-modal-submit"]').click();
  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await expect(companiesPage.getRow(name)).toBeVisible({ timeout: 10000 });
}

test.describe('Company Delete @regression @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should delete company on confirm', async ({ mainWindow }) => {
    const { companyName } = await createAndNavigateToCompany(mainWindow);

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

  test('Delete Orphans removes companies without contacts and keeps linked ones', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();

    const timestamp = Date.now().toString().slice(-6);
    const orphanName = `OrphanCo${timestamp}`;
    const linkedName = `LinkedCo${timestamp}`;

    // Company A: created via the modal with no relations — an orphan.
    await companiesPage.clickCreateCompany();
    const modal = mainWindow.locator('[role="dialog"]').first();
    await expect(modal).toBeVisible();
    await modal.locator('[data-testid="company-name-input"]').fill(orphanName);
    await modal.locator('[data-testid="company-modal-submit"]').click();
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Company B: seeded with a linked current employee (works_at relation),
    // so it must survive the orphan sweep.
    await seedCompanyWithEmployee(mainWindow, linkedName);

    // Both companies are in the list before the sweep.
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    await expect(companiesPage.getRow(orphanName)).toBeVisible({
      timeout: 10000,
    });
    await expect(companiesPage.getRow(linkedName)).toBeVisible({
      timeout: 10000,
    });

    // Run the orphan sweep from the companies list header.
    await mainWindow
      .locator('[data-testid="page-companies-delete-orphans-button"]')
      .click();

    const orphansDialog = mainWindow.locator(
      '[data-testid="delete-orphans-dialog"]'
    );
    await expect(orphansDialog).toBeVisible({ timeout: 10000 });

    // The scan preview must list the orphan and NOT the linked company.
    const preview = mainWindow.locator(
      '[data-testid="delete-orphans-preview"]'
    );
    await expect(preview).toBeVisible({ timeout: 10000 });
    await expect(preview).toContainText(orphanName);
    await expect(preview).not.toContainText(linkedName);

    // Pin the confirm branch: orphan deleted, linked company kept.
    await mainWindow.locator('[data-testid="delete-orphans-confirm"]').click();
    await expect(orphansDialog).not.toBeVisible({ timeout: 15000 });

    await expect(companiesPage.getRow(orphanName)).not.toBeVisible({
      timeout: 10000,
    });
    await expect(companiesPage.getRow(linkedName)).toBeVisible({
      timeout: 10000,
    });
  });
  test('row delete: cancel keeps the company, confirm removes it', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    const name = `RowDelCo${Date.now().toString().slice(-6)}`;
    await createCompanyViaModal(mainWindow, companiesPage, name);

    // Cancel: nothing is deleted
    await companiesPage.openRowDelete(name);
    await expect(companiesPage.deleteDialog).toBeVisible({ timeout: 3000 });
    await expect(companiesPage.deleteDialog).toContainText(name);
    await mainWindow.locator('[data-testid="company-delete-cancel"]').click();
    await expect(companiesPage.deleteDialog).not.toBeVisible({ timeout: 5000 });
    await expect(companiesPage.getRow(name)).toBeVisible();

    // Confirm: the row disappears from the refreshed list
    await companiesPage.openRowDelete(name);
    await mainWindow.locator('[data-testid="company-delete-confirm"]').click();
    await expect(companiesPage.deleteDialog).not.toBeVisible({
      timeout: 10000,
    });
    await expect(companiesPage.getRow(name)).not.toBeVisible({
      timeout: 10000,
    });
  });

  test('row delete warns about what is linked', async ({ mainWindow }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    const name = `LinkDelCo${Date.now().toString().slice(-6)}`;
    await seedCompanyWithEmployee(mainWindow, name);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    await expect(companiesPage.getRow(name)).toBeVisible({ timeout: 10000 });

    await companiesPage.openRowDelete(name);

    await expect(
      mainWindow.locator('[data-testid="company-delete-linked-contacts"]')
    ).toContainText(/\d+ links? to /, { timeout: 5000 });
    // The warning is the backend cascade count, never the "nothing linked" text.
    await expect(
      mainWindow.locator('[data-testid="company-delete-no-linked-contacts"]')
    ).toHaveCount(0);
    await mainWindow.locator('[data-testid="company-delete-cancel"]').click();
    await expect(companiesPage.getRow(name)).toBeVisible();
  });

  test('bulk delete removes every selected company after confirmation', async ({
    mainWindow,
  }) => {
    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await companiesPage.assertLoaded();
    const stamp = Date.now().toString().slice(-6);
    // Unlike each other on purpose: similar names trigger the duplicate
    // warning, which disables the Create button.
    const names = [`Harbor Bakery ${stamp}`, `Quantum Motors ${stamp}`];
    for (const name of names) {
      await createCompanyViaModal(mainWindow, companiesPage, name);
    }

    for (const name of names) await companiesPage.selectRow(name);
    await companiesPage.deleteSelectedButton.click();

    await expect(companiesPage.deleteDialog).toBeVisible({ timeout: 3000 });
    for (const name of names) {
      await expect(companiesPage.deleteDialog).toContainText(name);
    }
    await mainWindow.locator('[data-testid="company-delete-confirm"]').click();
    await expect(companiesPage.deleteDialog).not.toBeVisible({
      timeout: 15000,
    });
    for (const name of names) {
      await expect(companiesPage.getRow(name)).not.toBeVisible({
        timeout: 10000,
      });
    }
  });
});
