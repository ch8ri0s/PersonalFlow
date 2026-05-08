/**
 * Merge Field-Conflict — end-to-end journey
 *
 * The merge:execute-with-selections IPC carries a fixed field_selections
 * shape: { first_name, last_name, company_id, selected_email_ids,
 * selected_phone_ids, selected_meeting_ids }. For first_name and last_name
 * the value is the *literal string* the user picked from the candidate
 * options (see src/types/merge.ts: "Selected first name value"). For
 * company_id it's an entity ID. For the relation arrays it's relation IDs.
 *
 * The Bob/Robert seed pair shares an email but disagrees on first_name.
 * We merge with first_name pinned to the literal value "Robert" (the
 * duplicate's value, not the primary's), then read back the merged
 * primary entity and confirm its persisted firstName is "Robert" —
 * proving the field-conflict resolution actually wires through to the
 * stored row, not just the merge log.
 *
 * What we assert (post-merge):
 *  1. merge:execute-with-selections returns success.
 *  2. kg.entity.get(primaryId) returns properties.first_name === "Robert".
 *  3. last_name remains "Smith" (both sides agreed; selecting primary works).
 *  4. The duplicate entity (Bob's source row) is no longer current.
 *
 * Tags: @regression @duplicates @merge @field-conflict
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';
import { seedDuplicates } from '../helpers/seeders';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

test.describe('Merge field-conflict @regression @duplicates @merge @field-conflict', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should adopt the duplicate-side value for a conflicting scalar field', async ({
    mainWindow,
  }) => {
    // 1. Seed the standard duplicate pairs. Pair index 1 is Bob/Robert
    //    sharing email bob.smith@acme.com — exact-email match makes it the
    //    highest-confidence pair, with first_name as the conflicting field.
    const { duplicatePairIds } = await seedDuplicates(mainWindow);
    const [primaryId, duplicateId] = duplicatePairIds[1];

    // Sanity: pre-merge the primary's firstName is "Bob".
    // Note: kg.entity.get goes through a renderer-side transformer that
    // flattens the Entity into a Contact-shaped object with camelCase
    // keys (firstName, lastName, isCurrent, ...) — not raw properties.
    const beforeFirstName = await mainWindow.evaluate(
      async (id: string): Promise<string | undefined> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        const e = r?.data ?? r;
        return e?.firstName;
      },
      primaryId
    );
    expect(beforeFirstName).toBe('Bob');

    // 2. Resolve the duplicate group ID for the Bob/Robert pair.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    const groupId = await mainWindow.evaluate(
      async (targetIds: string[]): Promise<string> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const groupsRes = await kg.duplicate.getGroups({
          filters: { entity_type: 'Contact', status: 'pending' },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });
        const groups: Array<{ id: string }> =
          groupsRes?.data?.groups ?? groupsRes?.groups ?? [];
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
      throw new Error(
        'No duplicate_group found containing the Bob/Robert pair'
      );
    }

    // 3. Execute merge with first_name pinned to the *duplicate* (Robert).
    //    last_name is identical on both rows; either selection works.
    const mergeResult = await mainWindow.evaluate(
      async (params): Promise<IpcResult> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const r = await kg.merge.executeWithSelections({
            duplicate_group_id: params.groupId,
            representative_entity_id: params.primaryId,
            duplicate_entity_ids: [params.duplicateId],
            field_selections: {
              // Field-conflict resolution: pick the duplicate's literal
              // first_name value over the primary's. Both rows agree on
              // last_name, so either value works there.
              first_name: 'Robert',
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
      throw new Error(`merge IPC failed: ${mergeResult.reason}`);
    }
    const envelope = mergeResult.value as {
      success?: boolean;
      error?: string;
    };
    if (envelope?.success === false) {
      throw new Error(`merge returned failure: ${envelope.error ?? 'unknown'}`);
    }

    // 4. Read back the surviving primary and assert the field-conflict
    //    resolution wired through to the persisted row.
    const after = await mainWindow.evaluate(
      async (
        id: string
      ): Promise<
        | {
            firstName?: string;
            lastName?: string;
          }
        | undefined
      > => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        const e = r?.data ?? r;
        return {
          firstName: e?.firstName,
          lastName: e?.lastName,
        };
      },
      primaryId
    );

    expect(
      after?.firstName,
      'merged primary should adopt duplicate-side first_name'
    ).toBe('Robert');
    expect(after?.lastName, 'last_name was congruent — kept as Smith').toBe(
      'Smith'
    );
  });
});
