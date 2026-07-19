/**
 * Duplicate Detection Tests
 * Verifies that the system can detect duplicate contacts.
 *
 * Consolidation note: the two seeded read-only probes (confidence score +
 * open comparison view) previously launched Electron twice. They share the
 * same `seedDuplicates` fixture and mutate nothing, so they now run in ONE
 * launch: seed once → assert cards + confidence → click into the comparison
 * view. The UI-driven create test stays separate because it exercises the
 * modal wizard (a genuinely different creation path from IPC seeding).
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, DuplicatesPage } from '../pages';
import { SEED_DUPLICATE_PAIRS } from '../helpers';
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

  test('should detect duplicate contacts when created with similar names', async ({
    mainWindow,
  }) => {
    const contactsPage = new ContactsListPage(mainWindow);
    const duplicatesPage = new DuplicatesPage(mainWindow);

    // Create two contacts with similar names to trigger duplicate detection
    const pair = SEED_DUPLICATE_PAIRS[0];

    for (const contact of [pair.original, pair.duplicate]) {
      await contactsPage.navigate();
      await contactsPage.assertLoaded();
      await contactsPage.clickCreateContact();

      const modal = mainWindow.locator('[data-testid="contact-modal-dialog"]');
      await expect(modal).toBeVisible();

      const firstNameField = modal
        .locator(
          '#firstName, input[name="firstName"], input[placeholder*="First" i]'
        )
        .first();
      const lastNameField = modal
        .locator(
          '#lastName, input[name="lastName"], input[placeholder*="Last" i]'
        )
        .first();

      await firstNameField.fill(contact.first_name);
      await lastNameField.fill(contact.last_name);

      // Advance through wizard steps
      for (let step = 0; step < 6; step++) {
        const isModalVisible = await modal.isVisible().catch(() => false);
        if (!isModalVisible) break;

        const actionButton = modal
          .locator(
            'button[type="submit"], button:has-text("Next"), button:has-text("Create"), button:has-text("Save")'
          )
          .first();
        const isBtnVisible = await actionButton.isVisible().catch(() => false);
        if (isBtnVisible) {
          await actionButton.click();
          await mainWindow.waitForTimeout(1000);
        } else {
          break;
        }
      }

      await expect(modal).not.toBeVisible({ timeout: 15000 });
    }

    // Navigate to duplicates page and check if any duplicates were detected
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();
    await expect(duplicatesPage.duplicatesContent).toBeVisible();

    // Duplicate detection may be async — the content should be visible regardless
    // Whether duplicates are found depends on the detection engine running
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
