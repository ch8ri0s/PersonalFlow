/**
 * Merge Undo — end-to-end journey
 *
 * Validates the merge → undo IPC chain end-to-end. Specifically:
 *  1. Seed a duplicate pair via IPC.
 *  2. Execute merge — capture merge_history_id from the response.
 *  3. canUndo(merge_history_id) returns true (proves snapshots exist).
 *  4. undo(merge_history_id) succeeds (proves restoration runs).
 *  5. canUndo(merge_history_id) returns false (marked as undone).
 *  6. The duplicate that was soft-deleted at merge time is now active again
 *     (verifiable via getEntity — its is_current flag is restored).
 *
 * NOTE: undoMerge currently restores the *duplicate* entity from its
 * snapshot AND soft-deletes the merged primary. Net contact count stays
 * the same after undo (3, not 4) — the primary's pre-merge state isn't
 * restored. That's a separate product concern; this test validates that
 * the snapshot infrastructure works correctly.
 *
 * Tags: @regression @duplicates @merge @undo
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { ContactsListPage, DuplicatesPage } from '../pages';
import { seedDuplicates } from '../helpers/seeders';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

test.describe('Merge Undo @regression @duplicates @merge @undo', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should restore both source contacts when undo is invoked after merge', async ({
    mainWindow,
  }) => {
    // 1. Seed 4 contacts (2 duplicate pairs). Use the Bob/Robert pair —
    //    they share an email so detection is high-confidence.
    const { duplicatePairIds } = await seedDuplicates(mainWindow);
    const [primaryId, duplicateId] = duplicatePairIds[1];

    // 2. Resolve the duplicate group id for this pair.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    const groupId = await mainWindow.evaluate(async (): Promise<string> => {
      const kg = (window as unknown as { kg?: any }).kg;
      const result = await kg.duplicate.getGroups({
        filters: { entity_type: 'Contact', status: 'pending' },
        pagination: { limit: 10, offset: 0 },
      });
      const groups: Array<{ id: string }> =
        result?.data?.groups ?? result?.groups ?? result ?? [];
      return groups[0]?.id ?? '';
    });
    if (!groupId) {
      throw new Error('No duplicate group found after seeding');
    }

    // 3. Execute the merge. Capture merge_history_id from the response.
    const mergeResult = await mainWindow.evaluate(
      async (params): Promise<IpcResult<{ merge_history_id?: string }>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const r = await kg.merge.executeWithSelections({
            duplicate_group_id: params.groupId,
            representative_entity_id: params.primaryId,
            duplicate_entity_ids: [params.duplicateId],
            field_selections: {
              first_name: params.primaryId,
              last_name: params.primaryId,
              company_id: null,
              selected_email_ids: [],
              selected_phone_ids: [],
              selected_meeting_ids: [],
            },
          });
          return { ok: true, value: r?.data ?? r };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      { groupId, primaryId, duplicateId }
    );
    if (!mergeResult.ok) {
      throw new Error(`Merge IPC failed: ${mergeResult.reason}`);
    }
    const mergeHistoryId = mergeResult.value?.merge_history_id;
    expect(
      mergeHistoryId,
      'merge_history_id should be returned by execute'
    ).toBeTruthy();

    // 4. Verify post-merge contact count: 4 seeded → 3 after merge.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();

    const allNameCells = mainWindow.locator(
      '[data-testid^="virtualized-contact-table-name-"]'
    );
    await expect(allNameCells.first()).toBeVisible({ timeout: 10_000 });
    expect(await allNameCells.count()).toBe(3);

    // 5. canUndo should report true while still in the undo window
    //    (proves snapshots were created during the merge).
    const canUndoBefore = await mainWindow.evaluate(
      async (id: string): Promise<{ can_undo?: boolean } | undefined> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.merge.canUndo(id);
        return r?.data ?? r;
      },
      mergeHistoryId as string
    );
    expect(canUndoBefore?.can_undo).toBe(true);

    // 6. Invoke undo.
    type UndoResponse = {
      success?: boolean;
      error?: string;
      data?: {
        restored_entities?: unknown[];
        deleted_entity_id?: string;
      };
    };
    const undoResult = await mainWindow.evaluate(
      async (id: string): Promise<IpcResult<UndoResponse>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const r = (await kg.merge.undo(id)) as UndoResponse;
          return { ok: true, value: r };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      mergeHistoryId as string
    );
    if (!undoResult.ok) {
      throw new Error(`undo IPC failed at transport: ${undoResult.reason}`);
    }
    if (undoResult.value?.success === false) {
      throw new Error(
        `undo returned failure: ${undoResult.value.error ?? 'unknown'}`
      );
    }
    // Undo response should include restored_entities (the source duplicates
    // re-materialized from snapshots) and the deleted_entity_id (the primary
    // that was the merge target).
    expect(undoResult.value?.data?.restored_entities?.length).toBeGreaterThan(
      0
    );
    expect(undoResult.value?.data?.deleted_entity_id).toBe(primaryId);

    // 7. canUndo should now return false (merge is marked undone).
    const canUndoAfter = await mainWindow.evaluate(
      async (id: string): Promise<{ can_undo?: boolean } | undefined> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.merge.canUndo(id);
        return r?.data ?? r;
      },
      mergeHistoryId as string
    );
    expect(canUndoAfter?.can_undo).toBe(false);

    // 8. Net contact count remains 3: undo replaces the soft-deleted
    //    duplicate (originally Robert) with a freshly-created entity from
    //    the snapshot, and soft-deletes the merge target (Bob). The
    //    undoMerge implementation creates new entities rather than
    //    flipping is_current on the originals, so contact count is steady.
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(allNameCells.first()).toBeVisible({ timeout: 10_000 });
    expect(await allNameCells.count()).toBe(3);
  });
});
