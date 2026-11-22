/**
 * Duplicate Detection Tests
 * Verifies that the system can detect duplicate contacts.
 *
 * Consolidation note: the two seeded read-only probes (confidence score +
 * open comparison view) previously launched Electron twice. They share the
 * same `seedDuplicates` fixture and mutate nothing, so they now run in ONE
 * launch: seed once → assert cards + confidence → click into the comparison
 * view.
 *
 * Deletion note: a former "create similar contacts via the UI wizard, then
 * check the duplicates page" test was removed because it could not assert
 * anything real at the time: the fire-and-forget background check wrote the
 * legacy duplicate_suggestions table, while the Duplicates page lists
 * duplicate_GROUPS (kg.duplicate.getGroups); the old test "passed" only
 * because it asserted mere tab visibility. Since DW-282 the background check
 * (ContactCreationWorkflow.runBackgroundDuplicateCheck →
 * DuplicateDetectionService.checkContacts) queues review groups in
 * duplicate_groups, covered by
 * tests/integration/kg/dedup-edited-and-new-contacts.test.ts; a UI-driven
 * e2e for that path has not been re-added.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';
import { seedDuplicates } from '../helpers/seeders';

test.describe('Duplicate Detection @regression @duplicates', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should surface seeded duplicate pairs with confidence scores and open the comparison view', async ({
    mainWindow,
  }) => {
    // Seed once — both probes below read the same detected state.
    await seedDuplicates(mainWindow);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    // ── Cards render, each with a confidence score ──────────────────
    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    const cardCount = await duplicateCards.count();
    expect(cardCount).toBeGreaterThan(0);

    const firstConfidence = duplicateCards
      .first()
      .locator('[data-testid="duplicate-card-confidence"]');
    await expect(firstConfidence).toBeVisible();

    // ── Clicking a card opens the in-page comparison view ───────────
    // DuplicateGroupCard renders as an <article role="button"> whose
    // testid is `duplicate-card-{groupId}`. The entire card is the click
    // target. Duplicates.tsx routes 2-member groups → SideBySide and 3+ →
    // NWayMergeView; our seeded pairs have 2 members. Match either variant
    // to stay resilient against future membership changes.
    await duplicateCards.first().click();

    const comparisonView = mainWindow
      .locator(
        '[data-testid="duplicates-comparison-container"], [data-testid="nway-merge-view"]'
      )
      .first();
    await expect(comparisonView).toBeVisible({ timeout: 10_000 });
  });
});
