/**
 * Import Workflow Tests
 *
 * Verifies that the CSV bulk-import feature is reachable from the
 * contacts page and renders its workflow UI. Story 10.1 post-review
 * rewrite (2026-04-09): replaces the previous conditional-flow tests
 * that silently passed against an imaginary import UI.
 *
 * Entry point: Contacts page → "Actions" menu → "Import Contacts"
 * navigates to `/import-contacts` (ImportContacts.tsx). The import
 * flow does NOT live in the sidebar — it's accessed from the
 * contacts page dropdown.
 *
 * What is covered:
 *   1. The Actions menu exists on the contacts page
 *   2. The "Import Contacts" menu item navigates to /import-contacts
 *   3. The import page renders with its step wizard visible
 *
 * What is NOT covered (deferred — requires file-picker mocking
 * and/or the file_content IPC path which is not yet exercised by
 * E2E fixtures):
 *   4. Full CSV upload → mapping → validation → execute flow,
 *      including post-import assertion that contacts have email
 *      and company graph relations (E2E regression guard for
 *      Story 10.1 C2). Tracked as `test.fixme` — unskip when
 *      Playwright file-upload infrastructure lands.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';
import * as path from 'node:path';

test.describe('Import Workflow @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should expose Import Contacts in the contacts page actions menu', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Open the Actions dropdown
    const actionsButton = mainWindow.locator(
      '[data-testid="contact-actions-menu-button"]'
    );
    await expect(actionsButton).toBeVisible();
    await actionsButton.click();

    // "Import Contacts" menu item must be visible
    const importItem = mainWindow.locator(
      '[data-testid="contact-actions-import-item"]'
    );
    await expect(importItem).toBeVisible();
  });

  test('should navigate to /import-contacts when the menu item is clicked', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow
      .locator('[data-testid="contact-actions-menu-button"]')
      .click();
    await mainWindow
      .locator('[data-testid="contact-actions-import-item"]')
      .click();

    // Hash URL is `file://.../dist/index.html#/import-contacts` — the
    // `#` is not preceded by a path separator so the glob `**/#/...`
    // does NOT match. Use a regex (see BasePage.clickNavLink).
    await mainWindow.waitForURL(/#\/import-contacts(\b|$)/, {
      timeout: 5000,
    });

    // The ImportContacts page container must be rendered
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts"]')
    ).toBeVisible();
  });

  test('should render the step wizard on the import page', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    await mainWindow
      .locator('[data-testid="contact-actions-menu-button"]')
      .click();
    await mainWindow
      .locator('[data-testid="contact-actions-import-item"]')
      .click();
    await mainWindow.waitForURL(/#\/import-contacts(\b|$)/, {
      timeout: 5000,
    });

    // The step-wizard container and header are both rendered
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-header"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-steps-container"]')
    ).toBeVisible();

    // Back and History buttons are on the header
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-back-button"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts-history-button"]')
    ).toBeVisible();
  });

  /**
   * Full wizard drive-through end-to-end test — THE Story 10.1 C2
   * regression guard at the E2E level.
   *
   * Drives the real CSV bulk import from the contacts page actions
   * menu all the way through to execution, then verifies that the
   * imported contacts actually have their Email graph relations
   * wired up. Pre-C2, `createEntityRelations` was a stub and this
   * assertion would fail (contacts created, relations missing).
   * Post-C2, it delegates to ContactRelationService and relations
   * exist.
   *
   * The test uses:
   *   - `tests/fixtures/csv/valid-contacts.csv` — 10 rows with
   *     camelCase headers that auto-detect cleanly via
   *     ColumnMappingService
   *   - Playwright's `setInputFiles` to bypass the Electron file
   *     picker (targets the hidden <input type="file"> inside
   *     CSVUploadZone rather than a native open dialog)
   *   - A direct IPC query via `window.kg.relation.query` to
   *     assert `has_email` relations exist for imported contacts
   */
  test('should complete the full CSV wizard and create graph relations (C2 regression)', async ({
    mainWindow,
  }) => {
    test.setTimeout(60_000);

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    // Step 1: Open the Actions menu → Import Contacts
    await mainWindow
      .locator('[data-testid="contact-actions-menu-button"]')
      .click();
    await mainWindow
      .locator('[data-testid="contact-actions-import-item"]')
      .click();
    await mainWindow.waitForURL(/#\/import-contacts(\b|$)/, {
      timeout: 5000,
    });

    // Step 2: Upload the CSV fixture via the hidden file input.
    // setInputFiles works against the <input type="file"> regardless
    // of CSS visibility, so the drop-zone hover state does not need
    // to be simulated.
    const fixturePath = path.resolve(
      process.cwd(),
      'tests/fixtures/csv/valid-contacts.csv'
    );
    await mainWindow
      .locator('[data-testid="csv-upload-zone-input"]')
      .setInputFiles(fixturePath);

    // Step 3: Wait for the mapping step to render and advance.
    // ColumnMappingService.autoDetectMappings runs on mount of
    // ColumnMappingInterface — our CSV's camelCase headers
    // (firstName, lastName, email, phone, company, jobTitle, notes)
    // are all in the built-in mapping list so auto-detection should
    // cover every field and the Next button becomes enabled.
    await expect(
      mainWindow.locator('[data-testid="column-mapping-interface"]')
    ).toBeVisible({ timeout: 15_000 });

    const nextButton = mainWindow.locator(
      '[data-testid="column-mapping-interface-next"]'
    );
    await expect(nextButton).toBeEnabled({ timeout: 10_000 });
    await nextButton.click();

    // Step 4: Start validation. The page renders ValidationPrompt
    // with `validation-results-start` before validation runs, then
    // swaps to ValidationResultsContent with `validation-results-
    // proceed` once complete.
    const startValidation = mainWindow.locator(
      '[data-testid="validation-results-start"]'
    );
    await expect(startValidation).toBeVisible({ timeout: 10_000 });
    await startValidation.click();

    // Step 5: Wait for validation to complete and click Proceed.
    const proceedButton = mainWindow.locator(
      '[data-testid="validation-results-proceed"]'
    );
    await expect(proceedButton).toBeVisible({ timeout: 20_000 });
    await expect(proceedButton).toBeEnabled();
    await proceedButton.click();

    // Step 6: Confirm the options panel and kick off execution.
    const submitOptions = mainWindow.locator(
      '[data-testid="import-options-panel-submit"]'
    );
    await expect(submitOptions).toBeVisible({ timeout: 10_000 });
    await submitOptions.click();

    // Step 7 + 8 merged: poll the KG via IPC for has_email
    // relations.
    //
    // We do NOT assert on `[data-testid="import-execution-complete"]`
    // because ImportContacts.handleImportComplete immediately resets
    // the step to 'upload' when execution finishes — the completion
    // UI is rendered for a single frame and then replaced by the
    // upload zone again. Polling the KG sidesteps that race entirely
    // and is the more meaningful assertion anyway: what we care
    // about is that the DATABASE actually has the relations, not
    // that a specific DOM element blinked into view.
    //
    // Pre-C2 this poll would time out at 0 relations because
    // `BulkImportService.createEntityRelations` was a stub. Post-C2
    // it delegates to ContactRelationService and the 10 fixture
    // rows produce at least 10 `has_email` edges.
    const relationCount = await mainWindow.evaluate(async () => {
      const kg = (window as unknown as { kg?: any }).kg;
      if (!kg?.relation?.query) {
        return { ok: false, reason: 'window.kg.relation.query missing' };
      }
      // Poll up to 25 seconds — execution + relation creation take a
      // few seconds on top of the base batch-processing time. This
      // replaces the UI-level `toBeVisible` timeout.
      for (let attempt = 0; attempt < 25; attempt++) {
        try {
          const r = await kg.relation.query({
            relation_type: 'has_email',
            limit: 50,
          });
          const envelope = r as { success?: boolean; data?: unknown };
          if (envelope?.success) {
            const rows = Array.isArray(envelope.data)
              ? (envelope.data as unknown[])
              : ((envelope.data as { relations?: unknown[] })?.relations ?? []);
            if (rows.length >= 10) {
              return { ok: true, count: rows.length };
            }
          }
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      return { ok: true, count: 0 };
    });

    expect(
      relationCount.ok,
      'KG query for has_email relations must succeed'
    ).toBe(true);
    expect(
      relationCount.count,
      'expected at least 10 has_email relations after importing the 10-row fixture — this is the C2 regression guard'
    ).toBeGreaterThanOrEqual(10);
  });
});
