/**
 * Keyboard-Only Contact Create — GAP #13 (keyboard-only CRUD) of the
 * 2026-08-07 coverage-gap review (deferred-work.md, 2026-08-08 MED section).
 *
 * Behavior class pinned: the primary CRUD entry point (contact create) is
 * operable END-TO-END with the keyboard alone — no pointer input after the
 * initial page navigation:
 *
 *   Cmd/Ctrl+K opens the command palette (useCommandPalette.ts global
 *   keydown listener) → typing "/create contact" enters command mode and
 *   filters COMMANDS to the create-contact item
 *   (useCommandPaletteLogic.ts:180-192, label "/create contact" in en.json)
 *   → Enter selects it → handleSelectCommand opens the global ContactModal
 *   (setShowGlobalAddModal, AppLayout.tsx:335) → Tab reaches #firstName,
 *   Tab again reaches #lastName (StreamlinedContactForm.tsx BasicInfoSection)
 *   → Enter triggers implicit form submission (FormVariant.tsx <form> +
 *   type="submit" button) → contact is created and persists.
 *
 * Persistence is pinned twice: the row appears in the contacts list (live
 * kg:change-driven refresh) AND survives a full renderer reload (DB truth,
 * not optimistic UI). Exactly ONE row must exist for the name — the global
 * add path routes through FormVariant's workflow create AND AppLayout's
 * handleContactCreated (AppLayout.tsx:177-228), which issues a SECOND
 * dataService create after FormVariant already created the contact; if that
 * second create ever materializes a duplicate row instead of being
 * dedup-intercepted, the toHaveCount(1) assertions here fail — that is a
 * product bug, not a test to loosen.
 *
 * @tags @regression @navigation @accessibility @keyboard
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { ContactsListPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Press Tab (bounded) until the element with the given DOM id holds focus.
 * Returns true when reached. Checks BEFORE each press so an already-focused
 * target needs zero Tabs. A false return means the field is not reachable
 * by keyboard — the exact regression class this spec exists to catch.
 */
async function tabUntilFocused(
  mainWindow: Page,
  domId: string,
  maxTabs = 25
): Promise<boolean> {
  for (let i = 0; i < maxTabs; i++) {
    const focused = await mainWindow.evaluate(
      (id) => document.activeElement?.id === id,
      domId
    );
    if (focused) return true;
    await mainWindow.keyboard.press('Tab');
  }
  return mainWindow.evaluate((id) => document.activeElement?.id === id, domId);
}

test.describe('Keyboard-Only CRUD @regression @navigation @keyboard', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  // PRODUCT BUG (CONFIRMED on CI 2026-08-09, upgrading the spec header's
  // suspicion): the global/topbar create path DOUBLE-SUBMITS. FormVariant's
  // useFormSubmitHandler creates the contact (transformed payload), then
  // AppLayout.handleContactCreated re-creates via the legacy dataService
  // path with the RAW form shape — whose empty email row fails backend Zod:
  // "Invalid request parameters: streamlined_data.emails.0.address: Invalid
  // email" + "Error creating contact from topbar" land in the console and
  // trip the afterEach monitor (4 errors). The contact count stays 1 only
  // because the duplicate create FAILS validation. Fix: drop the redundant
  // re-create in AppLayout.handleContactCreated (AppLayout.tsx:177-228),
  // keep refetch+close like ContactModals.handleCreateSubmit. Un-fixme then.
  test.fixme('creates a contact end-to-end using only the keyboard (Cmd/Ctrl+K palette → /create contact → form → Enter)', async ({
    mainWindow,
  }) => {
    // Initial navigation to the contacts page (page-object click) — the
    // LAST pointer interaction in this test. Everything below is keyboard.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const ts = Date.now().toString().slice(-6);
    const firstName = `KeyOnly${ts}`;
    const lastName = `Created${ts}`;
    const fullName = `${firstName} ${lastName}`;

    // ── Open the command palette with the keyboard shortcut ───────────────
    // useCommandPalette.ts accepts metaKey OR ctrlKey + 'k'.
    await mainWindow.keyboard.press('ControlOrMeta+k');

    const paletteInput = mainWindow.locator(
      '[data-testid="command-palette-input"]'
    );
    await expect(paletteInput).toBeVisible();
    await expect(paletteInput).toBeFocused();

    // ── Command mode: "/create contact" filters to the create command ─────
    await mainWindow.keyboard.type('/create contact');

    const createCommand = mainWindow.locator(
      '[data-testid="command-item-create-contact"]'
    );
    await expect(createCommand).toBeVisible();
    // cmdk marks the active option; Enter acts on the selected item, so the
    // selection state must be confirmed before pressing Enter.
    await expect(createCommand).toHaveAttribute('aria-selected', 'true');
    // The filter must be unambiguous: only the create-contact command matches.
    await expect(
      mainWindow.locator('[data-testid^="command-item-"]')
    ).toHaveCount(1);

    await mainWindow.keyboard.press('Enter');

    // Palette closes and the global ContactModal opens (AppLayout.tsx:335)
    await expect(paletteInput).not.toBeVisible();
    const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
    await expect(modal).toBeVisible();

    // ── Fill the form keyboard-only ───────────────────────────────────────
    const firstNameInput = modal.locator('#firstName');
    const lastNameInput = modal.locator('#lastName');
    await expect(firstNameInput).toBeVisible();

    // Radix focuses into the dialog on open; Tab (bounded) must reach the
    // first form field. Failure here = keyboard-unreachable form.
    const reachedFirstName = await tabUntilFocused(mainWindow, 'firstName');
    expect(reachedFirstName, '#firstName must be reachable via Tab').toBe(true);

    await mainWindow.keyboard.type(firstName);
    await expect(firstNameInput).toHaveValue(firstName);

    // lastName is the immediately next tabbable control (BasicInfoSection
    // renders the two inputs adjacent, labels are not tabbable).
    await mainWindow.keyboard.press('Tab');
    await expect(lastNameInput).toBeFocused();
    await mainWindow.keyboard.type(lastName);
    await expect(lastNameInput).toHaveValue(lastName);

    // Implicit form submission: Enter inside a text input of a form with a
    // type="submit" button (FormVariant.tsx FormActions) submits the form.
    await mainWindow.keyboard.press('Enter');

    // Modal must close on successful create (validation failure or a create
    // error keeps it open and fails this assertion).
    await expect(modal).not.toBeVisible({ timeout: 15000 });

    // ── Persistence: live list refresh ────────────────────────────────────
    // Still on the contacts page — the created contact must appear via the
    // kg:change-driven refresh, without any manual interaction.
    const row = contactsPage.getRow(fullName);
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toHaveCount(1);

    // ── Persistence: DB truth (survives a full renderer reload) ───────────
    // Hash routing keeps #/contacts across reload; module caches are dropped
    // so the row can only come back from the database.
    await mainWindow.reload();
    await mainWindow.waitForLoadState('domcontentloaded');
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 30000 });
    await contactsPage.assertLoaded();

    const rowAfterReload = contactsPage.getRow(fullName);
    await expect(rowAfterReload).toBeVisible({ timeout: 10000 });
    // Exactly one contact with this name — see header: a duplicate row here
    // means the global-add double-create path materialized.
    await expect(rowAfterReload).toHaveCount(1);
  });
});
