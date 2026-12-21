/**
 * Duplicate Detection and Merge — end-to-end journey
 *
 * Journey: duplicate-detection-and-merge (P1)
 * Tags: @regression @duplicates @merge
 *
 * Consolidation note: this journey previously split its detect → compare →
 * merge steps across three Electron launches (detect card visible; open
 * comparison view; execute merge + assert count). They form a single
 * monotonic flow over one seeded dataset — the merge is the terminal step
 * and only mutates at the very end — so we run them as ONE multi-step test
 * in ONE launch. Seed once → assert list state → open detail/comparison →
 * merge via IPC → verify post-merge count.
 *
 * Steps:
 *  1. Seed a duplicate contact pair via IPC.
 *  2. Open the duplicates page; assert the pair is flagged (card visible).
 *  3. Click the card → side-by-side comparison view + merge button visible.
 *  4. Execute merge via IPC (window.kg.merge.executeWithSelections).
 *  5. Read back both entities via IPC: survivor keeps the selected
 *     literal names, loser is soft-deleted.
 *  6. Assert the merged contact list drops from 4 seeded to 3.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage, ContactsListPage } from '../pages';
import { seedDuplicates } from '../helpers/seeders';

type SeedResult = { ok: true; value: unknown } | { ok: false; reason: string };

test.describe('Duplicate detection and merge @regression @duplicates @merge', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should detect a seeded pair, open its comparison view, and merge it', async ({
    mainWindow,
  }) => {
    // Step 1: Seed duplicate pairs and run detection.
    // Pair index 1 (Bob Smith / Robert Smith) shares the exact same email
    // (bob.smith@acme.com) — the highest-confidence pair — so we merge that.
    const { duplicatePairIds } = await seedDuplicates(mainWindow);
    const [primaryId, duplicateId] = duplicatePairIds[1];

    // Step 2: Navigate to the duplicates page and assert the pair is
    // flagged — at least one duplicate card visible.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    // Step 3: Click the card to open the comparison view + merge button.
    await duplicateCards.first().click();

    const comparisonView = mainWindow
      .locator(
        '[data-testid="duplicates-comparison-container"], [data-testid="nway-merge-view"]'
      )
      .first();
    await expect(comparisonView).toBeVisible({ timeout: 10_000 });

    const mergeButton = mainWindow
      .locator(
        '[data-testid="duplicates-comparison-merge-button"], [data-testid="merge-execute-button"]'
      )
      .first();
    await expect(mergeButton).toBeVisible({ timeout: 5_000 });

    // Step 4: Look up the duplicate group ID for the Bob/Robert pair and
    // execute the merge via IPC — this is what the UI "Confirm Merge"
    // button ultimately calls via window.kg.merge.executeWithSelections.
    // This spec pins the executeWithSelections IPC contract directly. The
    // UI click path (preview overlay → Confirm Merge) is covered by
    // dedup-ui-end-to-end.spec.ts — it works headless; the old "headed-only
    // click" note here hid a broken preload bridge.
    const groupId = await mainWindow.evaluate(
      async (targetIds: string[]): Promise<string> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const result = await kg.duplicate.getGroups({
          filters: { entity_type: 'Contact', status: 'pending' },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });
        const groups: Array<{ id: string }> =
          result?.data?.groups ?? result?.groups ?? result ?? [];
        for (const g of groups) {
          const detailsRes = await kg.duplicate.getGroup(g.id);
          const details = detailsRes?.data ?? detailsRes;
          const memberIds = (details?.members ?? []).map(
            (m: { entity_id: string }) => m.entity_id
          );
          if (targetIds.every((id) => memberIds.includes(id))) {
            return g.id;
          }
        }
        return '';
      },
      [primaryId, duplicateId]
    );

    if (!groupId) {
      throw new Error('No duplicate group found for the Bob/Robert pair');
    }

    const mergeResult = await mainWindow.evaluate(
      async (params): Promise<SeedResult> => {
        const kg = (window as unknown as { kg?: any }).kg;
        if (!kg?.merge?.executeWithSelections) {
          return {
            ok: false,
            reason: 'window.kg.merge.executeWithSelections missing',
          };
        }
        try {
          const r = await kg.merge.executeWithSelections({
            duplicate_group_id: params.groupId,
            representative_entity_id: params.primaryId,
            duplicate_entity_ids: [params.duplicateId],
            field_selections: {
              // field_selections carry LITERAL string values for
              // first_name/last_name (see src/types/merge.ts:
              // "Selected first name value") — never entity IDs.
              // Keep the primary's values: Bob Smith.
              first_name: 'Bob',
              last_name: 'Smith',
              company_id: null,
              selected_email_ids: [],
              selected_phone_ids: [],
              selected_meeting_ids: [],
            },
          });
          return { ok: true, value: r };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      { groupId, primaryId, duplicateId }
    );

    if (!mergeResult.ok) {
      throw new Error(`Merge IPC failed: ${mergeResult.reason}`);
    }

    // Step 5: IPC read-backs — the merge must persist to the database,
    // not just return success. kg.entity.get projects Contacts into a
    // camelCase Contact shape (firstName, lastName, ...). The survivor
    // keeps the selected literal values; the merged duplicate is
    // soft-deleted (deleted_at set), so its entity read returns no data.
    const readBack = await mainWindow.evaluate(
      async (ids: { primaryId: string; duplicateId: string }) => {
        const kg = (window as unknown as { kg?: any }).kg;
        const primaryRes = await kg.entity.get({ id: ids.primaryId });
        const duplicateRes = await kg.entity.get({ id: ids.duplicateId });
        return {
          primaryFirstName: primaryRes?.data?.firstName,
          primaryLastName: primaryRes?.data?.lastName,
          duplicateStillReadable: Boolean(duplicateRes?.data),
        };
      },
      { primaryId, duplicateId }
    );
    expect(
      readBack.primaryFirstName,
      'survivor keeps the selected first_name'
    ).toBe('Bob');
    expect(
      readBack.primaryLastName,
      'survivor keeps the selected last_name'
    ).toBe('Smith');
    expect(
      readBack.duplicateStillReadable,
      'merged duplicate must be soft-deleted (entity get returns no data)'
    ).toBe(false);

    // Step 6: Assert the merged contact list — navigate to contacts list.
    // We seeded 4 contacts (2 duplicate pairs). After merging 1 pair,
    // exactly 3 contacts should remain.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const header = mainWindow.locator('[data-testid="page-contacts"]');
    await expect(header).toBeVisible();

    // The table renders name cells; each visible name cell == one contact
    // row. Use a retrying count assertion — the renderer's kg:change
    // fan-out is debounced, so a one-shot `.count()` races the refresh.
    const allNameCells = mainWindow.locator(
      '[data-testid^="virtualized-contact-table-name-"]'
    );
    await expect(allNameCells).toHaveCount(3, { timeout: 10_000 });
  });
});
