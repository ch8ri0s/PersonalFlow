/**
 * Company Contacts Tab Tests
 * Tests for the CompanyContactsTab: empty state, current-employee rendering,
 * and former-employee rendering.
 * @tags @regression @company @contacts-tab
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { CompaniesListPage, CompanyDetailPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Create a company via the UI and navigate to its detail page.
 * Returns the company name and page object.
 */
async function createCompanyAndNavigate(
  mainWindow: Page,
  prefix = 'ContactTabCo'
): Promise<{ companyName: string; detailPage: CompanyDetailPage }> {
  const companiesPage = new CompaniesListPage(mainWindow);
  await companiesPage.navigate();
  await companiesPage.assertLoaded();

  const timestamp = Date.now().toString().slice(-6);
  const companyName = `${prefix}${timestamp}`;

  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  await modal.locator('[data-testid="company-name-input"]').fill(companyName);
  await modal.locator('[data-testid="company-modal-submit"]').click();
  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);

  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName, detailPage };
}

/**
 * Navigate back to companies list and open the named company detail page.
 */
async function reloadCompanyDetail(
  mainWindow: Page,
  companyName: string
): Promise<CompanyDetailPage> {
  const companiesPage = new CompaniesListPage(mainWindow);
  await companiesPage.navigate();
  await companiesPage.assertLoaded();
  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();
  return detailPage;
}

/**
 * Seed a contact linked to a company with is_current=true.
 * Returns the contact entity id.
 */
async function seedCurrentEmployee(
  mainWindow: Page,
  companyName: string
): Promise<string> {
  const result = await mainWindow.evaluate(
    async (
      name
    ): Promise<{ ok: boolean; contactId?: string; reason?: string }> => {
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
        return { ok: true, contactId: r.data.contact.id as string };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    },
    companyName
  );

  if (!result.ok || !result.contactId) {
    throw new Error(`seedCurrentEmployee: ${result.reason ?? 'unknown error'}`);
  }
  return result.contactId;
}

/**
 * Seed a contact linked to a company, then replace the works_at relation
 * with one that has is_current=false to simulate a former employee.
 * Returns the contact entity id.
 */
async function seedFormerEmployee(
  mainWindow: Page,
  companyName: string
): Promise<string> {
  const result = await mainWindow.evaluate(
    async (
      name
    ): Promise<{ ok: boolean; contactId?: string; reason?: string }> => {
      const kg = (window as unknown as { kg?: any }).kg;
      if (!kg?.workflow?.createContact || !kg?.relation) {
        return { ok: false, reason: 'Required IPC methods missing' };
      }
      try {
        // Step 1: Create contact linked to company (is_current=true by default)
        const r = await kg.workflow.createContact({
          data: {
            first_name: 'Former',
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
        const contactId = r.data.contact.id as string;

        // Step 2: Find the works_at relation for this contact
        // findRelations -> kg:relation:query -> queryRelations returns ServiceResult<Relation[]>
        // so result.data is the array directly (not { relations: [...] })
        const relResult = await kg.relation.findRelations({
          fromEntityId: contactId,
          relationType: 'works_at',
        });
        const relations = Array.isArray(relResult?.data)
          ? relResult.data
          : (relResult?.data?.relations ?? []);
        if (!relResult?.success || !relations.length) {
          return {
            ok: false,
            reason: `works_at relation not found after creation (data type: ${typeof relResult?.data}, keys: ${Object.keys(relResult?.data ?? {}).join(',')})`,
          };
        }
        const worksAtRelation = relations[0];

        // Step 3: Update employment to is_current=false via contact:updateEmployment
        // This avoids the UNIQUE constraint that prevents delete+recreate of the same relation.
        const updateResult = await kg.contact.updateEmployment({
          contact_id: contactId,
          relation_id: worksAtRelation.id,
          is_current: false,
          end_date: '2024-12-31',
        });
        if (!updateResult?.success) {
          return {
            ok: false,
            reason:
              updateResult?.error ?? 'Failed to update employment to former',
          };
        }

        return { ok: true, contactId };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    },
    companyName
  );

  if (!result.ok || !result.contactId) {
    throw new Error(`seedFormerEmployee: ${result.reason ?? 'unknown error'}`);
  }
  return result.contactId;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe('Company Contacts Tab @regression @company @contacts-tab', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('Test A: shows empty state when company has no contacts', async ({
    mainWindow,
  }) => {
    await createCompanyAndNavigate(mainWindow, 'EmptyContactCo');

    // Navigate to the Contacts tab
    await mainWindow.locator('[data-testid="company-tab-contacts"]').click();

    await expect(
      mainWindow.locator('[data-testid="company-contacts-card"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="company-no-contacts-empty-state"]')
    ).toBeVisible({ timeout: 5000 });

    // Section headings must NOT appear for an empty company
    await expect(
      mainWindow.locator('[data-testid="current-employees-heading"]')
    ).not.toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="former-employees-heading"]')
    ).not.toBeVisible();
  });

  test('Test B: shows current-employee row for is_current=true relation', async ({
    mainWindow,
  }) => {
    const { companyName } = await createCompanyAndNavigate(
      mainWindow,
      'CurrentEmpCo'
    );

    // Seed a current employee linked to the just-created company
    const contactId = await seedCurrentEmployee(mainWindow, companyName);

    // Reload the company detail to pick up the new relation
    await reloadCompanyDetail(mainWindow, companyName);

    // Navigate to the Contacts tab
    await mainWindow.locator('[data-testid="company-tab-contacts"]').click();

    await expect(
      mainWindow.locator('[data-testid="company-contacts-card"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="current-employees-heading"]')
    ).toBeVisible({ timeout: 5000 });

    // The row for this specific contact must be present
    await expect(
      mainWindow.locator(`[data-testid="company-contact-current-${contactId}"]`)
    ).toBeVisible({ timeout: 5000 });

    // Exactly one current-employee row
    await expect(
      mainWindow.locator('[data-testid^="company-contact-current-"]')
    ).toHaveCount(1);

    // Former-employee section must not appear
    await expect(
      mainWindow.locator('[data-testid="former-employees-heading"]')
    ).not.toBeVisible();
  });

  test('Test C: shows former-employee row for is_current=false relation', async ({
    mainWindow,
  }) => {
    const { companyName } = await createCompanyAndNavigate(
      mainWindow,
      'FormerEmpCo'
    );

    // Seed a former employee (works_at with is_current=false)
    const contactId = await seedFormerEmployee(mainWindow, companyName);

    // Reload the company detail to pick up the updated relation
    await reloadCompanyDetail(mainWindow, companyName);

    // Navigate to the Contacts tab
    await mainWindow.locator('[data-testid="company-tab-contacts"]').click();

    await expect(
      mainWindow.locator('[data-testid="company-contacts-card"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="former-employees-heading"]')
    ).toBeVisible({ timeout: 5000 });

    // The row for this specific contact must be present
    await expect(
      mainWindow.locator(`[data-testid="company-contact-former-${contactId}"]`)
    ).toBeVisible({ timeout: 5000 });

    // Exactly one former-employee row
    await expect(
      mainWindow.locator('[data-testid^="company-contact-former-"]')
    ).toHaveCount(1);

    // Current-employee section must not appear
    await expect(
      mainWindow.locator('[data-testid="current-employees-heading"]')
    ).not.toBeVisible();
  });
});
