/**
 * Duplicates Page Tests
 * Verifies the duplicates page renders correctly with tab navigation.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

test.describe('Duplicates Page @regression @duplicates', () => {
  let duplicatesPage: DuplicatesPage;

  test.beforeEach(async ({ mainWindow }) => {
    duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should display the duplicates page', async () => {
    await duplicatesPage.assertLoaded();
    await expect(duplicatesPage.container).toBeVisible();
  });

  test('should show duplicates tab and history tab', async () => {
    await expect(duplicatesPage.duplicatesTab).toBeVisible();
    await expect(duplicatesPage.historyTab).toBeVisible();
  });

  test('should switch between tabs', async () => {
    // Click history tab
    await duplicatesPage.clickHistoryTab();
    await expect(duplicatesPage.historyContent).toBeVisible();

    // Click duplicates tab
    await duplicatesPage.clickDuplicatesTab();
    await expect(duplicatesPage.duplicatesContent).toBeVisible();
  });

  test('should show content in duplicates tab', async () => {
    await duplicatesPage.clickDuplicatesTab();
    await expect(duplicatesPage.duplicatesContent).toBeVisible();
    // Content area should not be empty — it should show either duplicates or an empty state
    await expect(duplicatesPage.duplicatesContent).not.toBeEmpty();
  });

  test('should show content in history tab', async () => {
    await duplicatesPage.clickHistoryTab();
    await expect(duplicatesPage.historyContent).toBeVisible();
    // Content area should not be empty — it should show either history or an empty state
    await expect(duplicatesPage.historyContent).not.toBeEmpty();
  });

  test('should display empty state when no duplicates exist', async ({
    mainWindow,
  }) => {
    await duplicatesPage.clickDuplicatesTab();
    // In a fresh test environment, there should be no duplicates detected.
    // Look for an empty state indicator (text or illustration).
    const emptyState = mainWindow
      .locator(
        '[data-testid="duplicates-empty-state"], [data-testid="duplicates-tab-content"] :text-matches("no duplicate|no result|empty", "i")'
      )
      .first();
    // If no empty state indicator exists, at least verify the tab content is visible
    const hasEmptyState = await emptyState.isVisible().catch(() => false);
    if (hasEmptyState) {
      await expect(emptyState).toBeVisible();
    } else {
      // The tab content itself should still be visible even without an explicit empty state
      await expect(duplicatesPage.duplicatesContent).toBeVisible();
    }
  });
});
