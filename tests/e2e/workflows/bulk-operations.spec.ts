/**
 * Bulk Operations Tests
 * Verifies selection, select-all, bulk delete execution, and restore
 * on the contacts list.
 *
 * Design note (2026-04-07): the previous version of this file used
 * `[data-testid="page-contacts-table"] input[type="checkbox"]`, which
 * matched zero elements because (a) `page-contacts-table` is dropped
 * by VirtualizedContactTable and (b) the real per-row checkbox testids
 * are `virtualized-contact-table-select-{uuid}`. Combined with
 * `if (checkboxCount > 0)` guards and no seeded data, every assertion
 * was a silent no-op. This rewrite wires seedMinimal, uses the real
 * row checkbox testids, and makes all assertions mandatory.
 *
 * The row checkboxes are plain `<input type="checkbox">` elements —
 * use Playwright's `toBeChecked()` matcher, NOT aria-checked.
 *
 * Restore note (2026-08-08, bug FIXED): the bulk-delete success toast's
 * "Undo" button (toast.successWithUndo → useContactBulkOperations
 * .undoBulkDelete → contactClient.bulkRestore) now works end to end.
 * `workflowBulkRestoreSchema` takes backend snake_case snapshots
 * (`[{ id, deleted_at }]`) — the shape the renderer client's
 * camelCase→snake_case request transform produces — and camelCase
 * `deletedAt` is rejected with VALIDATION_ERROR (contract pinned by the
 * IPC-boundary test below). contact:bulkDelete and contact:bulkRestore
 * also broadcast `kg:change` per affected contact, so the contacts list
 * refreshes live after both operations (covered by the live-refresh and
 * toast-Undo tests below).
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Locator, Page } from '@playwright/test';
import { ContactsListPage } from '../pages';
import { seedMinimal } from '../helpers/seeders';
import { SEED_CONTACTS } from '../helpers/seed-data';

const ROW_SELECT_PREFIX = 'virtualized-contact-table-select-';
const SELECT_ALL_TESTID = 'virtualized-contact-table-select-all';

/**
 * Returns a locator matching every per-row checkbox but NOT the header
 * select-all checkbox. Uses a single CSS selector with attribute
 * prefix match + `:not([data-testid="...-all"])` negation, because
 * chained Playwright locators mean "descendant" not "same element with
 * additional filter."
 *
 * Testid structure:
 *   virtualized-contact-table-select-{uuid-or-"all"}
 */
function rowCheckboxes(window: Page): Locator {
  return window.locator(
    `[data-testid^="${ROW_SELECT_PREFIX}"]:not([data-testid="${SELECT_ALL_TESTID}"])`
  );
}

/** The per-row checkbox for a specific seeded contact id. */
function rowCheckbox(window: Page, contactId: string): Locator {
  return window.locator(`[data-testid="${ROW_SELECT_PREFIX}${contactId}"]`);
}

test.describe('Bulk Operations @regression @workflows', () => {
  let contactsPage: ContactsListPage;
  let seededContactIds: string[];

  test.beforeEach(async ({ mainWindow }) => {
    // Seed 10 contacts via IPC so bulk selection has something to act on.
    // Keep the returned ids — the delete/restore tests target specific rows.
    const seeded = await seedMinimal(mainWindow);
    seededContactIds = seeded.contactIds;
    contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
      // Playwright's page.evaluate after a reload trips the app's CSP
      // violation reporter with blockedURI "eval" — test-harness noise,
      // not a product CSP regression (only fires in specs driving raw
      // kg.invoke probes post-reload).
      /CSP Violation Detected.*blockedURI: eval/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should select multiple contacts', async ({ mainWindow }) => {
    const checkboxes = rowCheckboxes(mainWindow);

    // With seedMinimal there are exactly 10 rows, so exactly 10 row
    // checkboxes (excluding the select-all header).
    await expect(checkboxes).toHaveCount(10);

    await checkboxes.first().check();
    await expect(checkboxes.first()).toBeChecked();

    await checkboxes.nth(1).check();
    await expect(checkboxes.nth(1)).toBeChecked();
    await expect(checkboxes.first()).toBeChecked();
  });

  test('should show bulk action toolbar when contacts selected', async ({
    mainWindow,
  }) => {
    const bulkToolbar = mainWindow.locator(
      '[data-testid="bulk-actions-toolbar"]'
    );
    const checkboxes = rowCheckboxes(mainWindow);

    // Toolbar must be hidden before any selection.
    await expect(bulkToolbar).toHaveCount(0);

    await checkboxes.first().check();
    await expect(checkboxes.first()).toBeChecked();

    await expect(bulkToolbar).toBeVisible({ timeout: 5000 });
  });

  test('should select all and deselect all via the header select-all', async ({
    mainWindow,
  }) => {
    const checkboxes = rowCheckboxes(mainWindow);
    const selectAll = mainWindow.locator(
      `[data-testid="${SELECT_ALL_TESTID}"]`
    );
    const bulkToolbar = mainWindow.locator(
      '[data-testid="bulk-actions-toolbar"]'
    );

    await expect(checkboxes).toHaveCount(10);

    // Select all → every row checkbox is checked, toolbar shows count 10.
    await selectAll.check();
    for (let i = 0; i < 10; i++) {
      await expect(checkboxes.nth(i)).toBeChecked();
    }
    await expect(bulkToolbar).toBeVisible({ timeout: 5000 });
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-count"]')
    ).toContainText('10');

    // Deselect all → nothing checked, toolbar gone.
    await selectAll.uncheck();
    for (let i = 0; i < 10; i++) {
      await expect(checkboxes.nth(i)).not.toBeChecked();
    }
    await expect(bulkToolbar).toHaveCount(0);
  });

  test('should bulk delete exactly the selected contacts via the toolbar', async ({
    mainWindow,
  }) => {
    const toDelete = seededContactIds.slice(0, 3);
    const toKeep = seededContactIds.slice(3);

    // Select 3 specific seeded contacts by id.
    for (const id of toDelete) {
      await rowCheckbox(mainWindow, id).check();
    }
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-count"]')
    ).toContainText('3');

    // Toolbar delete → confirmation dialog.
    await mainWindow.locator('[data-testid="bulk-actions-delete"]').click();
    const dialog = mainWindow.locator('[data-testid="bulk-delete-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await expect(
      dialog.locator('[data-testid="bulk-delete-title"]')
    ).toContainText('3');
    // Preview lists the selected contacts.
    for (const id of toDelete) {
      await expect(
        dialog.locator(`[data-testid="bulk-delete-preview-${id}"]`)
      ).toBeVisible();
    }

    await dialog.locator('[data-testid="bulk-delete-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });

    // Reload on purpose: this test pins SQLite persistence (DB state, not
    // renderer state). The live, no-reload refresh is pinned by the next
    // test.
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(rowCheckboxes(mainWindow)).toHaveCount(7, {
      timeout: 10_000,
    });
    for (const id of toDelete) {
      await expect(rowCheckbox(mainWindow, id)).toHaveCount(0);
    }
    for (const id of toKeep) {
      await expect(rowCheckbox(mainWindow, id)).toBeVisible();
    }
  });

  // Fixed 2026-08-08: contact:bulkDelete now broadcasts kg:change per
  // deleted contact, so the list refetches live.
  test('contacts list refreshes immediately after a bulk delete (no reload)', async ({
    mainWindow,
  }) => {
    const toDelete = seededContactIds.slice(0, 3);
    for (const id of toDelete) {
      await rowCheckbox(mainWindow, id).check();
    }
    await mainWindow.locator('[data-testid="bulk-actions-delete"]').click();
    const dialog = mainWindow.locator('[data-testid="bulk-delete-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await dialog.locator('[data-testid="bulk-delete-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });

    // No reload: the live list must drop to exactly the 7 survivors.
    await expect(rowCheckboxes(mainWindow)).toHaveCount(7, {
      timeout: 10_000,
    });
    for (const id of toDelete) {
      await expect(rowCheckbox(mainWindow, id)).toHaveCount(0);
    }
  });

  test('should restore bulk-deleted contacts with their emails (IPC boundary)', async ({
    mainWindow,
  }) => {
    const toDelete = seededContactIds.slice(0, 3);

    // Delete via the same contact:bulkDelete channel the UI uses, so we
    // can capture the (id, deleted_at) snapshots (raw kg.invoke — no key
    // transform, so we see the handler's backend snake_case shape).
    const deleteResult = (await mainWindow.evaluate(async (ids) => {
      return await globalThis.kg.invoke('contact:bulkDelete', {
        contact_ids: ids,
      });
    }, toDelete)) as {
      success: boolean;
      data?: { snapshots?: Array<{ id: string; deleted_at: string }> };
    };
    expect(deleteResult.success).toBe(true);
    const snapshots = deleteResult.data?.snapshots ?? [];
    expect(snapshots).toHaveLength(3);
    for (const snapshot of snapshots) {
      // Backend snake_case: an ISO timestamp under `deleted_at`.
      expect(snapshot.deleted_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }

    // Deletion is visible after reload (DB state, not renderer state).
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(rowCheckboxes(mainWindow)).toHaveCount(7, {
      timeout: 10_000,
    });

    // Contract pin, rejected direction: the pre-fix camelCase `deletedAt`
    // shape must now FAIL schema validation — nothing may be restored by it.
    const camelCaseResult = (await mainWindow.evaluate(async (snaps) => {
      return await globalThis.kg.invoke('contact:bulkRestore', {
        snapshots: snaps.map((s) => ({ id: s.id, deletedAt: s.deleted_at })),
      });
    }, snapshots)) as { success: boolean; code?: string };
    expect(camelCaseResult.success).toBe(false);
    expect(camelCaseResult.code).toBe('VALIDATION_ERROR');

    // Contract pin, accepted direction: backend snake_case `deleted_at`
    // snapshots restore successfully (this is the shape the renderer
    // client's request transform produces from the UI Undo path).
    const restoreResult = (await mainWindow.evaluate(async (snaps) => {
      return await globalThis.kg.invoke('contact:bulkRestore', {
        snapshots: snaps,
      });
    }, snapshots)) as {
      success: boolean;
      data?: { successful?: number };
    };
    expect(restoreResult.success).toBe(true);
    expect(restoreResult.data?.successful).toBe(3);

    // All 10 rows are back after reload.
    await mainWindow.reload();
    await mainWindow.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(rowCheckboxes(mainWindow)).toHaveCount(10, {
      timeout: 10_000,
    });
    for (const id of toDelete) {
      await expect(rowCheckbox(mainWindow, id)).toBeVisible();
    }

    // ...WITH their emails: read the restored entities back from the DB
    // and match each against its seed email (seedMinimal creates
    // contacts in SEED_CONTACTS order).
    const restored = await mainWindow.evaluate(async (ids) => {
      const result = await globalThis.kg.invoke('kg:entity:getByType', {
        type: 'Contact',
        limit: 200,
        lightweight: false,
      });
      const data = result?.data as { entities?: unknown[] } | undefined;
      const entities = (data?.entities ?? []) as Array<Record<string, unknown>>;
      return ids.map((id) => {
        const entity = entities.find((e) => e.id === id);
        return entity ? { id, email: entity.email } : null;
      });
    }, toDelete);

    for (let i = 0; i < toDelete.length; i++) {
      expect(restored[i]).not.toBeNull();
      expect(restored[i]?.email).toBe(SEED_CONTACTS[i].email);
    }
  });

  // Fixed 2026-08-08: proves bugs 6+7 together through the real UI — bulk
  // delete refreshes the list live (kg:change broadcast), and the toast's
  // Undo button restores every contact through contactClient.bulkRestore
  // (camelCase deletedAt → request transform → snake_case deleted_at →
  // schema accepts), with the restored rows reappearing live (no reload).
  test('bulk delete toast Undo restores all contacts in the live list', async ({
    mainWindow,
  }) => {
    const toDelete = seededContactIds.slice(0, 3);

    for (const id of toDelete) {
      await rowCheckbox(mainWindow, id).check();
    }
    await mainWindow.locator('[data-testid="bulk-actions-delete"]').click();
    const dialog = mainWindow.locator('[data-testid="bulk-delete-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await dialog.locator('[data-testid="bulk-delete-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });

    // Live refresh after delete: 7 survivors, no reload.
    await expect(rowCheckboxes(mainWindow)).toHaveCount(7, {
      timeout: 10_000,
    });

    // The success toast renders an Undo button (10s window) — click it.
    const undoButton = mainWindow.locator('button[aria-label="Undo"]');
    await expect(undoButton).toBeVisible({ timeout: 5000 });
    await undoButton.click();

    // Live refresh after restore: all 10 rows back, the deleted 3 visible
    // again — still without any reload.
    await expect(rowCheckboxes(mainWindow)).toHaveCount(10, {
      timeout: 10_000,
    });
    for (const id of toDelete) {
      await expect(rowCheckbox(mainWindow, id)).toBeVisible();
    }
  });
});
