/**
 * Merge Undo — end-to-end journey
 *
 * Validates the merge → undo IPC chain end-to-end. Specifically:
 *  1. Seed a duplicate pair via IPC.
 *  2. Execute merge — capture merge_history_id from the response.
 *  3. canUndo(merge_history_id) returns true (proves snapshots exist).
 *  4. undo(merge_history_id) succeeds (proves restoration runs).
 *  5. canUndo(merge_history_id) returns false (marked as undone).
 *  6. The source entity that was soft-deleted at merge time is back at
 *     is_current=1 with its ORIGINAL UUID (not a clone with a new ID).
 *  7. Net contact count returns to the pre-merge total (4, not 3) — the
 *     merge target stays alive, source is restored alongside it.
 *
 * Background: prior to the proper-undo fix, undoMerge restored sources
 * by createEntity (clones with new UUIDs) and soft-deleted the target as
 * a workaround. Net count stayed at 3, IDs changed, FK references to the
 * original source entity were left orphaned. This test guards against
 * regression to that behavior.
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

    // Resolve the group by MEMBERSHIP — find the group containing both
    // seeded entity IDs. Never take groups[0]: seeding creates multiple
    // groups (one per pair) and their ordering is not guaranteed.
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
      throw new Error('No duplicate group found containing the seeded pair');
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
              // field_selections carry LITERAL string values for
              // first_name/last_name (see src/types/merge.ts), never
              // entity IDs. Deliberately pick the DUPLICATE's first_name
              // ("Robert") so the post-undo assertion that the primary is
              // back to "Bob" proves the property revert actually ran.
              first_name: 'Robert',
              last_name: 'Smith',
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
    // Use a retrying count assertion rather than a one-shot
    // `.count()` snapshot: the renderer's kg:change fan-out is coalesced
    // behind a 150ms trailing debounce (UnifiedDataSubscriptionManager),
    // so the list can legitimately still be mid-refresh for a moment
    // after the mutating IPC call resolves. `toHaveCount` polls until it
    // matches (or times out), which is required for correctness here —
    // a plain `.count()` read is a race against that debounce window.
    await expect(allNameCells).toHaveCount(3, { timeout: 10_000 });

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
    // Undo response includes restored_entities (the source duplicates
    // brought back is_current=1 by EntityLifecycleService.restore) and the
    // deleted_entity_id field (now semantically misleading: it names the
    // merge target whose properties were reverted, NOT a deleted entity).
    expect(undoResult.value?.data?.restored_entities?.length).toBeGreaterThan(
      0
    );
    expect(undoResult.value?.data?.deleted_entity_id).toBe(primaryId);
    // Restored entities preserve their original UUIDs — no clones, no
    // fresh IDs. This is the core proper-undo invariant.
    const restoredIds = (undoResult.value?.data?.restored_entities ?? []).map(
      (e) => (e as { id?: string }).id
    );
    expect(restoredIds).toContain(duplicateId);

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

    // 8. Net contact count returns to 4 (the pre-merge total). Both source
    //    entities are present at their original IDs: the merge target
    //    (primaryId) had its properties reverted but stays current; the
    //    soft-deleted duplicate (duplicateId) is back at is_current=1.
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    // As above: the Contacts page stays mounted across this navigate()
    // (same route, no remount/fresh initial fetch), so recovering from
    // the stale post-merge list depends entirely on the debounced
    // kg:change subscription refetch. Poll via `toHaveCount` instead of
    // reading `.count()` once — see comment at the post-merge assertion.
    await expect(allNameCells).toHaveCount(4, { timeout: 10_000 });

    // 9. The original primary entity is still the live row at primaryId
    //    (proper undo does NOT soft-delete it — just reverts properties).
    //    The merge wrote first_name "Robert" onto the primary; undo must
    //    revert it to the pre-merge snapshot values "Bob Smith". Asserting
    //    the actual names (not just truthiness) pins the property revert.
    const primaryAfterUndo = await mainWindow.evaluate(
      async (
        id: string
      ): Promise<{ firstName?: string; lastName?: string }> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        return {
          firstName: r?.data?.firstName,
          lastName: r?.data?.lastName,
        };
      },
      primaryId
    );
    expect(
      primaryAfterUndo.firstName,
      'undo must revert first_name to the pre-merge value'
    ).toBe('Bob');
    expect(
      primaryAfterUndo.lastName,
      'undo must revert last_name to the pre-merge value'
    ).toBe('Smith');
  });
});
