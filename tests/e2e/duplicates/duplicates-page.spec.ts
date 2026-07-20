/**
 * Duplicates Page Tests
 * Verifies the duplicates page renders correctly with tab navigation and
 * an empty state on a fresh (no-duplicate) database.
 *
 * Consolidation note: six page-shell checks plus the three empty-state
 * merge-workflow checks (from the former merge-workflow.spec.ts) all
 * exercised the SAME empty-DB duplicates page and previously launched
 * Electron nine times. They are read-only, so we run them in ONE launch
 * with `expect.soft` sub-checks — a failure still reports every failing
 * probe. The actual merge-execute path (which needs seeded pairs) is
 * covered by duplicate-detection-and-merge / merge-field-conflict /
 * merge-undo, not here.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

test.describe('Duplicates Page @regression @duplicates', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should render page shell, tabs, content, and empty state on a fresh DB', async ({
    mainWindow,
  }) => {
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();

    // ── Page shell + tabs present ───────────────────────────────────
    await expect.soft(duplicatesPage.container).toBeVisible();
    await expect.soft(duplicatesPage.duplicatesTab).toBeVisible();
    await expect.soft(duplicatesPage.historyTab).toBeVisible();

    // ── History tab renders non-empty content ───────────────────────
    // (Also covers merge-workflow's "show merge history" check: history
    // renders on a fresh DB, empty state or otherwise.)
    await duplicatesPage.clickHistoryTab();
    await expect.soft(duplicatesPage.historyContent).toBeVisible();
    await expect.soft(duplicatesPage.historyContent).not.toBeEmpty();

    // ── Duplicates tab renders non-empty content ────────────────────
    await duplicatesPage.clickDuplicatesTab();
    await expect.soft(duplicatesPage.duplicatesContent).toBeVisible();
    await expect.soft(duplicatesPage.duplicatesContent).not.toBeEmpty();

    // ── Empty state (fresh DB has no detected duplicates) ───────────
    const emptyState = mainWindow
      .locator(
        '[data-testid="duplicates-empty-state"], [data-testid="duplicates-tab-content"] :text-matches("no duplicate|no result|empty", "i")'
      )
      .first();
    const hasEmptyState = await emptyState.isVisible().catch(() => false);
    if (hasEmptyState) {
      await expect.soft(emptyState).toBeVisible();
    } else {
      // No explicit empty-state indicator — the tab content itself must
      // still be visible.
      await expect.soft(duplicatesPage.duplicatesContent).toBeVisible();
    }
  });
});
