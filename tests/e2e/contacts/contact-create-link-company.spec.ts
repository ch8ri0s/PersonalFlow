/**
 * Contact Create + Link Company Tests
 * Tests that a contact can be created and linked to an existing company
 * via the company autocomplete in the creation form.
 * @tags @regression @contact @create @company-link
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, ContactDetailPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Seed a company entity directly via IPC so it exists before the contact
 * creation flow runs. Returns the company entity ID.
 *
 * We use window.kg.workflow.createContact with a company name — the
 * ContactRelationService upserts the Company entity and returns its ID
 * via created_relations[].to_entity_id on the contact result.
 * We then soft-delete the throwaway contact so it does not pollute
 * the contacts list.
 */
async function seedCompany(
  mainWindow: import('@playwright/test').Page,
  companyName: string
): Promise<string> {
  const result = await mainWindow.evaluate(
    async (
      name
    ): Promise<{ ok: boolean; companyId?: string; reason?: string }> => {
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
            first_name: '__seed__',
            last_name: '__seed__',
            company: name,
          },
        });
        if (!r?.success || !r?.data?.contact?.id) {
          return {
            ok: false,
            reason: r?.error ?? 'createContact returned failure',
          };
        }
        const worksAt = (r.data.created_relations ?? []).find(
          (rel: any) => rel.relation_type === 'works_at'
        );
        if (!worksAt) {
          return {
            ok: false,
            reason: 'works_at relation not found in response',
          };
        }
        // Soft-delete the throwaway contact immediately so it does not
        // show up in the contacts list during the test.
        try {
          await kg.entity.delete({ id: r.data.contact.id });
        } catch {
          // Non-fatal: the contact just stays in the list but won't
          // affect the company-link assertion.
        }
        return { ok: true, companyId: worksAt.to_entity_id };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    },
    companyName
  );

  if (!result.ok || !result.companyId) {
    throw new Error(`seedCompany: ${result.reason ?? 'unknown error'}`);
  }
  return result.companyId;
}

test.describe('Contact Create + Link Company @regression @contact @create @company-link', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('should create a contact linked to an existing company and show the link on the detail page', async ({
    mainWindow,
  }) => {
    const COMPANY_NAME = 'Acme Corp';

    // Step 1 — Seed the company so it exists in the autocomplete.
    const companyId = await seedCompany(mainWindow, COMPANY_NAME);

    // Step 2 — Navigate to contacts.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Step 3 — Open the new contact modal.
    const timestamp = Date.now().toString().slice(-6);
    const firstName = `LinkCo${timestamp}`;
    const lastName = `Test${timestamp}`;

    await contactsPage.clickCreateContact();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // Step 4 — Fill first name and last name.
    await modal.locator('#firstName').first().fill(firstName);
    await modal.locator('#lastName').first().fill(lastName);

    // Step 5 — Type the company name in the CompanyAutocomplete to trigger
    // the autocomplete dropdown, then select the existing company.
    const companyInput = modal.locator('[data-testid="company-autocomplete"]');
    await companyInput.locator('input').fill(COMPANY_NAME);

    // Wait for the dropdown to appear and select the first option (the
    // existing "Acme Corp" entity — not the "Create new" option).
    const dropdown = modal.locator(
      '[data-testid="company-autocomplete-dropdown"]'
    );
    await expect(dropdown).toBeVisible({ timeout: 5000 });

    // The seeded company MUST appear as an existing-entity option (not the
    // "Create new" entry). If it does not, the autocomplete search is broken
    // — fail loudly instead of silently creating a duplicate company.
    const existingOption = dropdown
      .locator('button')
      .filter({ hasText: COMPANY_NAME })
      .filter({ hasNotText: 'Create new' })
      .first();
    await expect(existingOption).toBeVisible({ timeout: 5000 });
    await existingOption.click();

    // Step 6 — Submit the form.
    const submitButton = modal
      .locator('button[type="submit"], button:has-text("Create Contact")')
      .first();
    await submitButton.click();

    // Wait for the modal to close (creation succeeded).
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // Wait briefly for the list to refresh.
    await mainWindow.waitForTimeout(1000);

    // Step 7 — Navigate to the newly created contact's detail page.
    await contactsPage.clickContact(`${firstName} ${lastName}`);

    const detailPage = new ContactDetailPage(mainWindow);
    await detailPage.assertLoaded();

    // Step 8 — Assert the company link is visible on the Company tab.
    await detailPage.clickTab('company');

    // The CompanyTab renders [data-testid="contact-company-name"] when a
    // company is linked, or [data-testid="contact-no-company-empty-state"]
    // when it is not. We assert the company name is present.
    const companyNameEl = mainWindow.locator(
      '[data-testid="contact-company-name"]'
    );
    await expect(companyNameEl).toBeVisible({ timeout: 5000 });
    await expect(companyNameEl).toContainText(COMPANY_NAME);

    // Step 9 — Assert via IPC that the created works_at relation targets the
    // SEEDED company entity (not a freshly created duplicate). The contact id
    // comes from the detail route (#/contacts/<id>).
    const contactId = new URL(mainWindow.url()).hash.split('/').pop();
    expect(contactId).toBeTruthy();

    const relationCheck = await mainWindow.evaluate(
      async (args: { contactId: string }) => {
        const kg = (window as unknown as { kg?: any }).kg;
        if (!kg?.relation?.findRelations) {
          return { ok: false, reason: 'window.kg.relation missing' };
        }
        const relResult = await kg.relation.findRelations({
          fromEntityId: args.contactId,
          relationType: 'works_at',
        });
        const relations = Array.isArray(relResult?.data)
          ? relResult.data
          : (relResult?.data?.relations ?? []);
        if (!relResult?.success || !relations.length) {
          return { ok: false, reason: 'no works_at relation found' };
        }
        // Tolerate both key shapes (preload camelCase transform vs raw
        // backend snake_case payloads).
        const targets = relations.map(
          (rel: any) => rel.toEntityId ?? rel.to_entity_id
        );
        return { ok: true, targets };
      },
      { contactId: contactId as string }
    );

    expect(relationCheck.ok, relationCheck.reason).toBe(true);
    expect(relationCheck.targets).toContain(companyId);
  });
});
