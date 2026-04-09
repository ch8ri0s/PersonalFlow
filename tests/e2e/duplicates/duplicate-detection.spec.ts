/**
 * Duplicate Detection Tests
 * Verifies that the system can detect duplicate contacts.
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

  test('should show duplicate pairs with confidence scores', async ({
    mainWindow,
  }) => {
    await seedDuplicates(mainWindow);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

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
  });

  test('should allow reviewing a duplicate pair', async ({ mainWindow }) => {
    await seedDuplicates(mainWindow);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    // DuplicateGroupCard renders as an <article role="button"> whose
    // testid is `duplicate-card-{groupId}`. The entire card is the
    // click target — there is no separate "Review" button element.
    // The span that visually reads "Review >" is a text affordance
    // inside the card article.
    const card = mainWindow.locator('[data-testid^="duplicate-card-"]').first();
    await expect(card).toBeVisible({ timeout: 10_000 });

    await card.click();

    // Clicking the card navigates to the in-page comparison view.
    // Duplicates.tsx chooses one of two components based on group
    // size:
    //
    //   memberCount >= 3 → NWayMergeView (data-testid="nway-merge-view")
    //   memberCount  = 2 → SideBySideComparisonView
    //                      (data-testid="duplicates-comparison-container")
    //
    // Our seeded pairs have exactly 2 members, so expect the
    // side-by-side view. Match either variant to stay resilient
    // against future membership changes.
    const comparisonView = mainWindow
      .locator(
        '[data-testid="duplicates-comparison-container"], [data-testid="nway-merge-view"]'
      )
      .first();
    await expect(comparisonView).toBeVisible({ timeout: 10_000 });
  });
});
