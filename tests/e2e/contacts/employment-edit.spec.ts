/**
 * Employment Edit Tests — GAP #4 (employment editing) of the 2026-08-07
 * coverage-gap review (deferred-work.md, 2026-08-08 MED section).
 *
 * Behavior class pinned: the works_at-currency edit path — the
 * silent-corruption hotspot where employment currency lives in the relation's
 * PROPERTIES JSON (`properties.is_current` / `properties.end_date`), NOT the
 * row-level `is_current` soft-delete flag (src/services/kg/CLAUDE.md).
 *
 *  1. Marking a CURRENT employment former via EmploymentEditModal
 *     (src/renderer/src/components/Employment/EmploymentEditModal.tsx —
 *     uncheck "currently working", set dates, save) persists
 *     is_current=false + end_date into the relation PROPERTIES (asserted via
 *     kg:relation:query IPC read-back, exact values), and the company detail
 *     Contacts tab reclassifies the person Current → Former.
 *  2. Re-activating the same employment (re-check "currently working")
 *     UPDATES the same relation row — CompanyRelationManager
 *     .updateWorksAtRelation (src/services/kg/workflows/contactRelation/
 *     company/CompanyRelationManager.ts:364) merges properties on the
 *     existing relation, no delete+recreate — so the
 *     idx_relations_unique_active UNIQUE index on
 *     (from_entity_id, to_entity_id, relation_type) WHERE deleted_at IS NULL
 *     (migration 20251108000000) is never touched: no unique-constraint
 *     error, end_date is cleared (buildWorksAtUpdates defense-in-depth
 *     guard + JSON.stringify dropping undefined), and the person moves back
 *     to the Current section.
 *
 * @tags @regression @contact @employment
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page, Locator } from '@playwright/test';
import {
  CompaniesListPage,
  CompanyDetailPage,
  ContactsListPage,
  ContactDetailPage,
} from '../pages';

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
 * Same pattern as company-contacts-tab.spec.ts.
 */
async function createCompanyAndNavigate(
  mainWindow: Page,
  prefix = 'EmpEditCo'
): Promise<{ companyName: string }> {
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

  await companiesPage.clickCompany(companyName);
  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName };
}

/**
 * Seed a contact linked to a company with a CURRENT works_at relation
 * (kg.workflow.createContact with `company` creates the relation with
 * properties.is_current=true). Returns the contact entity id.
 * Same IPC pattern as company-contacts-tab.spec.ts seedCurrentEmployee,
 * extended with caller-controlled names so the test can navigate the
 * contacts list to this contact afterwards.
 */
async function seedCurrentEmployee(
  mainWindow: Page,
  args: { companyName: string; firstName: string; lastName: string }
): Promise<string> {
  const result = await mainWindow.evaluate(
    async (
      a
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
            first_name: a.firstName,
            last_name: a.lastName,
            company: a.companyName,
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
    args
  );

  if (!result.ok || !result.contactId) {
    throw new Error(`seedCurrentEmployee: ${result.reason ?? 'unknown error'}`);
  }
  return result.contactId;
}

interface WorksAtReadback {
  count: number;
  relationId?: string;
  properties?: Record<string, unknown>;
}

/**
 * IPC read-back of the contact's works_at relation(s).
 *
 * kg.relation.findRelations (src/main/preload/relation.ts) maps
 * { fromEntityId, relationType } to the snake_case kg:relation:query payload
 * and returns the RAW backend relations — snake_case fields with the
 * properties JSON already parsed. This is the persisted-value truth the
 * UI assertions are checked against.
 */
async function readWorksAt(
  mainWindow: Page,
  contactId: string
): Promise<WorksAtReadback> {
  const result = await mainWindow.evaluate(
    async (id): Promise<WorksAtReadback & { error?: string }> => {
      const kg = (window as unknown as { kg?: any }).kg;
      if (!kg?.relation?.findRelations) {
        return { count: 0, error: 'window.kg.relation.findRelations missing' };
      }
      const res = await kg.relation.findRelations({
        fromEntityId: id,
        relationType: 'works_at',
      });
      if (!res?.success) {
        return {
          count: 0,
          error: res?.error ?? 'kg:relation:query returned failure',
        };
      }
      const rels = Array.isArray(res.data) ? res.data : [];
      const rel = rels[0];
      const properties =
        rel && typeof rel.properties === 'string'
          ? JSON.parse(rel.properties)
          : rel?.properties;
      return { count: rels.length, relationId: rel?.id, properties };
    },
    contactId
  );
  if (result.error) {
    throw new Error(`readWorksAt: ${result.error}`);
  }
  return result;
}

/**
 * Navigate to the contact's detail page (via the contacts list) and open
 * the Company tab where EmploymentHistoryCard renders
 * (src/renderer/src/components/ContactDetail/CompanyTab.tsx:86).
 */
async function openContactCompanyTab(
  mainWindow: Page,
  fullName: string
): Promise<void> {
  const contactsPage = new ContactsListPage(mainWindow);
  await contactsPage.navigate();
  await contactsPage.assertLoaded();
  await contactsPage.clickContact(fullName);

  const detailPage = new ContactDetailPage(mainWindow);
  await detailPage.assertLoaded();
  await detailPage.clickTab('company');

  await expect(
    mainWindow.locator('[data-testid="employment-history-card"]')
  ).toBeVisible({ timeout: 5000 });
}

/**
 * Open the EmploymentEditModal for the single employment record (index 0).
 * The pencil button (employment-edit-0) is opacity-0 until the record row
 * is hovered (EmploymentHistoryCard group-hover), so hover first.
 */
async function openEmploymentEditModal(mainWindow: Page): Promise<Locator> {
  const record = mainWindow.locator('[data-testid="employment-record-0"]');
  await expect(record).toBeVisible();
  await record.hover();
  await mainWindow.locator('[data-testid="employment-edit-0"]').click();

  const modal = mainWindow.locator('[data-testid="employment-edit-modal"]');
  await expect(modal).toBeVisible();
  return modal;
}

/**
 * Open the named company's detail page and its Contacts tab.
 */
async function openCompanyContactsTab(
  mainWindow: Page,
  companyName: string
): Promise<void> {
  const companiesPage = new CompaniesListPage(mainWindow);
  await companiesPage.navigate();
  await companiesPage.assertLoaded();
  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  await mainWindow.locator('[data-testid="company-tab-contacts"]').click();
  await expect(
    mainWindow.locator('[data-testid="company-contacts-card"]')
  ).toBeVisible();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe('Employment Edit @regression @contact @employment', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  test('marking employment former persists to relation properties, reclassifies company sections, and re-activation succeeds on the same relation', async ({
    mainWindow,
  }) => {
    // ── Setup: company via UI + current employee via workflow IPC ─────────
    const { companyName } = await createCompanyAndNavigate(mainWindow);
    const ts = Date.now().toString().slice(-6);
    const firstName = `EmpEdit${ts}`;
    const lastName = `Person${ts}`;
    const fullName = `${firstName} ${lastName}`;
    const contactId = await seedCurrentEmployee(mainWindow, {
      companyName,
      firstName,
      lastName,
    });

    // Baseline read-back: exactly one works_at relation, CURRENT in properties
    const seeded = await readWorksAt(mainWindow, contactId);
    expect(seeded.count).toBe(1);
    expect(seeded.properties?.is_current).toBe(true);
    const relationId = seeded.relationId;
    expect(relationId).toEqual(expect.any(String));

    // ── Phase 1: mark the employment former via the edit modal ────────────
    await openContactCompanyTab(mainWindow, fullName);
    const modal = await openEmploymentEditModal(mainWindow);

    const isCurrentCheckbox = modal.locator(
      '[data-testid="employment-edit-is-current"]'
    );
    const endDateInput = modal.locator(
      '[data-testid="employment-edit-end-date"]'
    );

    // Modal must hydrate from properties.is_current: checkbox checked and
    // end date locked while current (EmploymentEditModal disabled={isCurrent})
    await expect(isCurrentCheckbox).toHaveAttribute('aria-checked', 'true');
    await expect(endDateInput).toBeDisabled();

    // Uncheck "currently working" → end date becomes editable
    await isCurrentCheckbox.click();
    await expect(isCurrentCheckbox).toHaveAttribute('aria-checked', 'false');
    await expect(endDateInput).toBeEnabled();

    // Mid-month dates on purpose: month-bucket display can never straddle a
    // timezone boundary, and start < end satisfies both the form and the
    // CompanyRelationManager.validateDateRange gate.
    await modal
      .locator('[data-testid="employment-edit-job-title"]')
      .fill('Senior Engineer');
    await modal
      .locator('[data-testid="employment-edit-start-date"]')
      .fill('2024-02-15');
    await endDateInput.fill('2025-06-15');

    await modal.locator('[data-testid="employment-edit-save"]').click();
    // On failure the error renders in employment-edit-error and the modal
    // stays open — this close assertion is the success gate.
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // IPC read-back: exact persisted VALUES in the relation properties.
    // Currency must have flipped in PROPERTIES (not the row flag) — if the
    // save had soft-deleted the row instead, count would drop to 0 here.
    const former = await readWorksAt(mainWindow, contactId);
    expect(former.count).toBe(1);
    expect(former.relationId).toBe(relationId);
    expect(former.properties?.is_current).toBe(false);
    expect(former.properties?.end_date).toBe('2025-06-15');
    expect(former.properties?.start_date).toBe('2024-02-15');
    expect(former.properties?.title).toBe('Senior Engineer');

    // Contact detail UI reflects former status (current badge gone after
    // the onRefresh triggered by save)
    await expect(
      mainWindow.locator('[data-testid="employment-current-badge-0"]')
    ).not.toBeVisible();

    // Company detail Contacts tab: person moved Current → Former
    await openCompanyContactsTab(mainWindow, companyName);
    await expect(
      mainWindow.locator(`[data-testid="company-contact-former-${contactId}"]`)
    ).toBeVisible({ timeout: 5000 });
    await expect(
      mainWindow.locator('[data-testid="former-employees-heading"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="current-employees-heading"]')
    ).not.toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="company-contact-current-${contactId}"]`)
    ).toHaveCount(0);

    // ── Phase 2: re-activate the same employment ──────────────────────────
    await openContactCompanyTab(mainWindow, fullName);
    const modal2 = await openEmploymentEditModal(mainWindow);

    const isCurrentCheckbox2 = modal2.locator(
      '[data-testid="employment-edit-is-current"]'
    );
    const endDateInput2 = modal2.locator(
      '[data-testid="employment-edit-end-date"]'
    );

    await expect(isCurrentCheckbox2).toHaveAttribute('aria-checked', 'false');
    await isCurrentCheckbox2.click();
    await expect(isCurrentCheckbox2).toHaveAttribute('aria-checked', 'true');
    // Checking "currently working" clears and re-locks the end date
    // (useEmploymentEditForm.setIsCurrent)
    await expect(endDateInput2).toBeDisabled();
    await expect(endDateInput2).toHaveValue('');

    await modal2.locator('[data-testid="employment-edit-save"]').click();
    // Designed behavior: updateWorksAtRelation updates the SAME relation row
    // (property merge), so the unique-active index cannot fire. A
    // unique-constraint error would surface in employment-edit-error and
    // keep the modal open, failing this assertion.
    await expect(modal2).not.toBeVisible({ timeout: 15000 });

    // IPC read-back: current again, end_date CLEARED, other values preserved,
    // still the same single relation row.
    const reactivated = await readWorksAt(mainWindow, contactId);
    expect(reactivated.count).toBe(1);
    expect(reactivated.relationId).toBe(relationId);
    expect(reactivated.properties?.is_current).toBe(true);
    // buildWorksAtUpdates guard sets end_date=undefined when is_current=true;
    // JSON.stringify drops the key, so the property must be absent.
    expect(reactivated.properties?.end_date ?? null).toBeNull();
    expect(reactivated.properties?.start_date).toBe('2024-02-15');
    expect(reactivated.properties?.title).toBe('Senior Engineer');

    // Contact detail UI shows the current badge again
    await expect(
      mainWindow.locator('[data-testid="employment-current-badge-0"]')
    ).toBeVisible({ timeout: 5000 });

    // Company detail Contacts tab: person moved back Former → Current
    await openCompanyContactsTab(mainWindow, companyName);
    await expect(
      mainWindow.locator(`[data-testid="company-contact-current-${contactId}"]`)
    ).toBeVisible({ timeout: 5000 });
    await expect(
      mainWindow.locator('[data-testid="current-employees-heading"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="former-employees-heading"]')
    ).not.toBeVisible();
    await expect(
      mainWindow.locator(`[data-testid="company-contact-former-${contactId}"]`)
    ).toHaveCount(0);
  });
});
