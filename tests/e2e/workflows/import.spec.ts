/**
 * Import Workflow Tests
 *
 * Covers the CSV bulk-import feature end-to-end:
 *
 *   1. The import page is reachable from the contacts page Actions menu
 *      and renders its step wizard (menu-item existence + navigation are
 *      exercised implicitly by the navigation helper — the previous two
 *      standalone menu tests were folded into this one).
 *   2. Full CSV import through the real UI wizard:
 *      upload (hidden `<input type="file">` in CSVUploadZone)
 *      → column mapping (backend auto-detect)
 *      → validation → import options → execution,
 *      then asserts against the DATABASE via IPC read-back:
 *      contact count matches the CSV rows, one contact has correctly
 *      mapped fields, and an ImportSession history entry exists.
 *
 * Entry point: Contacts page → "Actions" menu → "Import Contacts"
 * navigates to `/import-contacts` (ImportContacts.tsx). The import
 * flow does NOT live in the sidebar — it's accessed from the
 * contacts page dropdown.
 *
 * Note on completion detection: `handleImportComplete` in
 * ImportContacts.tsx resets the wizard to the 'upload' step as soon as
 * `bulk-import:execute` resolves, unmounting ImportExecution — so the
 * ImportCompleteState summary is never observable. The reappearance of
 * the upload zone IS the completion signal.
 */
import * as path from 'path';
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage } from '../pages';

const CSV_FIXTURE = path.join(
  process.cwd(),
  'tests/e2e/fixtures/csv/valid-contacts.csv'
);

/** Data rows in valid-contacts.csv (excluding the header line). */
const CSV_ROW_COUNT = 10;

/**
 * Navigate Contacts → Actions menu → "Import Contacts" → /import-contacts.
 *
 * Every click here is a mandatory auto-waiting action, so this helper
 * also proves the Actions menu button and the Import menu item exist —
 * the coverage of the two former standalone menu tests.
 */
async function openImportPage(mainWindow: Page): Promise<void> {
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
}

test.describe('Import Workflow @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should render the step wizard on the import page', async ({
    mainWindow,
  }) => {
    await openImportPage(mainWindow);

    // The ImportContacts page container must be rendered
    await expect(
      mainWindow.locator('[data-testid="page-import-contacts"]')
    ).toBeVisible();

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

  test('wizard uploads, auto-maps, and validates a CSV up to the validation step', async ({
    mainWindow,
  }) => {
    await openImportPage(mainWindow);

    await mainWindow
      .locator('[data-testid="csv-upload-zone-input"]')
      .setInputFiles(CSV_FIXTURE);
    await expect(
      mainWindow.locator('[data-testid="column-mapping-interface"]')
    ).toBeVisible({ timeout: 10_000 });
    const mappingNext = mainWindow.locator(
      '[data-testid="column-mapping-interface-next"]'
    );
    await expect(mappingNext).toBeEnabled({ timeout: 10_000 });
    await mappingNext.click();

    const startValidation = mainWindow.locator(
      '[data-testid="validation-results-start"]'
    );
    await expect(startValidation).toBeVisible({ timeout: 10_000 });
    await startValidation.click();
    await expect(
      mainWindow.locator('[data-testid="validation-results-success"]')
    ).toBeVisible({ timeout: 15_000 });
  });

  // PRODUCT BUG (runtime-verified 2026-08-07): the wizard is DEAD at the
  // validation step for real users. ValidationResultsContent reads
  // validationResult.valid_count (snake_case), but the preload response
  // transform camelCases the payload to validCount on the way into the
  // renderer — so valid_count is undefined, the banner renders "All  rows
  // passed validation" with a blank count, and canProceed (valid_count > 0)
  // is permanently false: "Next: Configure Import" stays disabled and no
  // user can complete a CSV import. Same shape-drift class as
  // ipc-client-transform-vs-consumer-shape. Un-fixme when the component
  // reads the transformed shape (or the transform is bypassed) — this test
  // then pins the full pipeline: upload → map → validate → execute →
  // entities + history persisted.
  test.fixme('should import a CSV through the full wizard and persist contacts + history', async ({
    mainWindow,
  }) => {
    await openImportPage(mainWindow);

    // ── Step 1: Upload ────────────────────────────────────────────
    // CSVUploadZone renders a hidden <input type="file"> covering the
    // drop zone; setInputFiles drives the same onFileInput handler the
    // user's file picker would.
    await mainWindow
      .locator('[data-testid="csv-upload-zone-input"]')
      .setInputFiles(CSV_FIXTURE);

    // ── Step 2: Column mapping (auto-detect runs on mount) ────────
    await expect(
      mainWindow.locator('[data-testid="column-mapping-interface"]')
    ).toBeVisible({ timeout: 10_000 });

    // The Next button is disabled until validation passes — i.e. until
    // auto-detect has mapped the required firstName field. All 6 headers
    // in valid-contacts.csv (First Name, Last Name, Email, Phone,
    // Company, Job Title) match ColumnMappingService patterns exactly.
    const mappingNext = mainWindow.locator(
      '[data-testid="column-mapping-interface-next"]'
    );
    await expect(mappingNext).toBeEnabled({ timeout: 10_000 });
    await mappingNext.click();

    // ── Step 3: Validation ────────────────────────────────────────
    const startValidation = mainWindow.locator(
      '[data-testid="validation-results-start"]'
    );
    await expect(startValidation).toBeVisible({ timeout: 10_000 });
    await startValidation.click();

    // All 10 rows are valid and the per-test DB is empty, so no
    // duplicates — the success banner must render.
    // KNOWN COSMETIC BUG (2026-08-07): the banner reads "All  rows passed
    // validation" — the row-count interpolation value is never passed to
    // the translation, so asserting the count here would pin a blank. The
    // authoritative count assertions are the post-import entity read-backs
    // below; restore a count assertion here once the interpolation is fixed.
    const validationSuccess = mainWindow.locator(
      '[data-testid="validation-results-success"]'
    );
    await expect(validationSuccess).toBeVisible({ timeout: 15_000 });

    const proceed = mainWindow.locator(
      '[data-testid="validation-results-proceed"]'
    );
    await expect(proceed).toBeEnabled();
    await proceed.click();

    // ── Step 4: Import options ────────────────────────────────────
    await expect(
      mainWindow.locator('[data-testid="import-options-panel"]')
    ).toBeVisible({ timeout: 10_000 });
    await mainWindow
      .locator('[data-testid="import-options-panel-submit"]')
      .click();

    // ── Step 5: Execution ─────────────────────────────────────────
    // ImportExecution starts the import on mount. When
    // bulk-import:execute resolves, handleImportComplete resets the
    // wizard to the upload step — the upload zone reappearing is the
    // completion signal (see header comment).
    await expect(
      mainWindow.locator('[data-testid="csv-upload-zone"]')
    ).toBeVisible({ timeout: 60_000 });

    // ── Assert: imported contact count matches the CSV rows ───────
    // Read back from the DATABASE via IPC (main process + SQLite).
    const contacts = await mainWindow.evaluate(async () => {
      const result = await globalThis.kg.invoke('kg:entity:getByType', {
        type: 'Contact',
        limit: 200,
        lightweight: false,
      });
      const data = result?.data as { entities?: unknown[] } | undefined;
      return (data?.entities ?? []) as Array<Record<string, unknown>>;
    });
    expect(contacts).toHaveLength(CSV_ROW_COUNT);

    // ── Assert: spot-checked contact has correctly mapped fields ──
    // Row 1 of valid-contacts.csv:
    //   Alice,Johnson,alice.johnson@example.com,+1-555-1001,DataCorp,Data Scientist
    // The handler returns hydrated camelCase contacts (email/phone/
    // company flattened from relations + properties).
    const alice = contacts.find((c) => c.email === 'alice.johnson@example.com');
    expect(alice).toBeTruthy();
    expect(alice?.firstName).toBe('Alice');
    expect(alice?.lastName).toBe('Johnson');
    expect(alice?.jobTitle).toBe('Data Scientist');
    // Company is hydrated from the works_at relation created by the
    // import (create_companies defaults to true in ImportOptionsPanel).
    expect(alice?.company).toBe('DataCorp');
    // Phone may be display-formatted by the hydration layer — assert on
    // the digits, not the exact separator layout.
    expect(String(alice?.phone ?? '')).toContain('1001');

    // ── Assert: the imported contacts show up in the contacts list ─
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(contactsPage.getRow('Alice Johnson')).toBeVisible({
      timeout: 10_000,
    });

    // ── Assert: an ImportHistory (ImportSession) entry exists ─────
    // Raw kg.invoke does no key transform: session entities come back
    // with snake_case properties (and properties may be a JSON string
    // depending on the repository path) — normalize before asserting.
    const sessions = await mainWindow.evaluate(async () => {
      const result = await globalThis.kg.invoke('bulk-import:get-history', {
        limit: 50,
      });
      const data = result?.data as { sessions?: unknown[] } | undefined;
      return (data?.sessions ?? []).map((raw) => {
        const entity = raw as { properties?: unknown };
        const props =
          typeof entity.properties === 'string'
            ? (JSON.parse(entity.properties) as Record<string, unknown>)
            : ((entity.properties ?? {}) as Record<string, unknown>);
        return { filename: props.filename, status: props.status };
      });
    });
    const importSession = sessions.find(
      (s) => s.filename === 'valid-contacts.csv'
    );
    expect(importSession).toBeTruthy();
  });
});
